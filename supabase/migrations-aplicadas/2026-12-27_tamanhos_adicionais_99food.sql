-- APLICADA em 2026-12-18. 1) tamanhos/adicionais de pedidos de fora baixam a ficha certa; 2) regularização escolhendo tamanho e adicionais;
-- 3) extrato com origem 99food. Depende de 2026-12-26 a/b. Rollback: _rollback_2026-12-27_tamanhos_adicionais_99food.sql
-- Vínculo de tamanho/adicional usa a chave "<item externo>><opção externa>" (tamanho do próprio item: "<item>>"), então não muda índice.
set local lock_timeout = '5s';

do $g$
begin
  if (select md5(replace(prosrc, E'\r', '')) from pg_proc where oid = 'public._insumos_baixar_externo(uuid,uuid)'::regprocedure) <> 'e662c8cd90dbbfa2303f5b264fb6bc49' then
    raise exception 'tamanhos: _insumos_baixar_externo mudou; revisar antes de aplicar';
  end if;
  if (select md5(replace(prosrc, E'\r', '')) from pg_proc where oid = 'public.estoque_regularizar_item(uuid,uuid,uuid,uuid,boolean)'::regprocedure) not in ('fa8393abd78a7016de203159d0e863ca', 'f001cbb75c2fe007df3d746ddeaefece') then
    -- produção e arquivo 2026-12-26_a diferem só por um comentário
    raise exception 'tamanhos: estoque_regularizar_item mudou; revisar antes de aplicar';
  end if;
end $g$;

-- composição da ficha, com a mesma regra do checkout: tamanho com linhas próprias substitui a base; adicional soma
create function public._composicao_ficha(p_produto_id uuid, p_tamanho_id uuid, p_opcoes jsonb, p_quantidade integer)
returns table (ingrediente_id uuid, quantidade numeric)
language sql stable security definer set search_path to 'public' as $$
  select x.ingrediente_id, sum(x.qtd)
  from (
    select l.ingrediente_id, l.quantidade * p_quantidade as qtd
    from ficha_linhas l
    where l.produto_id = p_produto_id and l.opcao_id is null
      and case when exists (select 1 from ficha_linhas t where t.produto_id = p_produto_id and t.tamanho_id = p_tamanho_id)
               then l.tamanho_id = p_tamanho_id else l.tamanho_id is null end
    union all
    select l.ingrediente_id, l.quantidade * coalesce((o->>'quantidade')::int, 1) * p_quantidade
    from jsonb_array_elements(coalesce(p_opcoes, '[]'::jsonb)) o
    join ficha_linhas l on l.produto_id = p_produto_id and l.opcao_id = (o->>'opcao_id')::uuid
  ) x
  group by x.ingrediente_id
$$;

-- o que o item de fora diz sobre tamanho e adicionais, pelos vínculos da conta (e, na conta fonte, pelo cardápio importado)
create function public._escolhas_item_externo(p_pedido_item_id uuid, p_produto_id uuid)
returns jsonb
language plpgsql stable security definer set search_path to 'public' as $$
declare
  v_item record;
  v_fonte boolean;
  v_tamanho uuid;
  v_opcoes jsonb := '[]'::jsonb;
  v_sem integer := 0;
  o jsonb;
  v_link record;
  v_local uuid;
begin
  select i.origem_item_id, i.opcoes, p.integracao_id into v_item from pedido_itens i join pedidos p on p.id = i.pedido_id where i.id = p_pedido_item_id;
  if not found then return null; end if;
  v_fonte := exists (select 1 from loja_integracoes where id = v_item.integracao_id and fonte_catalogo);

  select tamanho_id into v_tamanho from produto_vinculos_externos
    where integracao_id = v_item.integracao_id and tipo = 'tamanho' and origem <> 'sugerido' and produto_id = p_produto_id
      and item_externo_id = v_item.origem_item_id || '>';

  for o in select * from jsonb_array_elements(case when jsonb_typeof(v_item.opcoes) = 'array' then v_item.opcoes else '[]'::jsonb end) loop
    v_local := null;
    select tipo, tamanho_id, opcao_id into v_link from produto_vinculos_externos
      where integracao_id = v_item.integracao_id and tipo in ('tamanho', 'opcao') and origem <> 'sugerido' and produto_id = p_produto_id
        and item_externo_id = v_item.origem_item_id || '>' || (o->>'id_externo');
    if found and v_link.tipo = 'tamanho' then
      if exists (select 1 from produto_tamanhos where id = v_link.tamanho_id and produto_id = p_produto_id) then
        v_tamanho := v_link.tamanho_id;
        continue;
      end if;
    elsif found then
      select po.id into v_local from produto_opcoes po join produto_grupos g on g.id = po.grupo_id where po.id = v_link.opcao_id and g.produto_id = p_produto_id;
    elsif v_fonte then
      select po.id into v_local from produto_opcoes po join produto_grupos g on g.id = po.grupo_id
        where po.ifood_opcao_id = o->>'id_externo' and g.produto_id = p_produto_id limit 1;
    end if;
    if v_local is null then
      v_sem := v_sem + 1;
    else
      v_opcoes := v_opcoes || jsonb_build_object('opcao_id', v_local, 'quantidade', coalesce((o->>'quantidade')::int, 1));
    end if;
  end loop;

  return jsonb_build_object(
    'tamanho_id', v_tamanho,
    'opcoes', v_opcoes,
    'falta_tamanho', v_tamanho is null and exists (select 1 from ficha_linhas where produto_id = p_produto_id and tamanho_id is not null),
    'falta_opcao', v_sem > 0 and exists (select 1 from ficha_linhas where produto_id = p_produto_id and opcao_id is not null));
end $$;

revoke all on function public._composicao_ficha(uuid, uuid, jsonb, integer) from public, anon, authenticated;
revoke all on function public._escolhas_item_externo(uuid, uuid) from public, anon, authenticated;
grant execute on function public._composicao_ficha(uuid, uuid, jsonb, integer) to service_role;
grant execute on function public._escolhas_item_externo(uuid, uuid) to service_role;

create or replace function public._insumos_baixar_externo(p_pedido_id uuid, p_loja_id uuid)
returns void
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  r record;
  e jsonb;
begin
  for r in
    select i.id, i.quantidade, i.nome_produto_no_momento as nome, p.id as produto_id
    from pedido_itens i
    join produtos p on p.id = _item_externo_produto(i.pedido_id, p_loja_id, i.origem_item_id)
    join produto_ficha f on f.produto_id = p.id and f.ativa
    where i.pedido_id = p_pedido_id
    order by i.id
  loop
    e := _escolhas_item_externo(r.id, r.produto_id);
    if not (e->>'falta_tamanho')::boolean then
      insert into pedido_item_insumos (pedido_item_id, ingrediente_id, pedido_id, loja_id, quantidade, custo_unitario, expira_em)
      select r.id, c.ingrediente_id, p_pedido_id, p_loja_id, c.quantidade, g.custo, now()
      from _composicao_ficha(r.produto_id, (e->>'tamanho_id')::uuid, e->'opcoes', r.quantidade) c
      join ingredientes g on g.id = c.ingrediente_id and g.loja_id = p_loja_id
      on conflict do nothing;
    end if;
    if (e->>'falta_tamanho')::boolean or (e->>'falta_opcao')::boolean then
      insert into estoque_sem_vinculo (loja_id, pedido_id, pedido_item_id, nome, quantidade)
      values (p_loja_id, p_pedido_id, r.id, r.nome || ' (conferir ingredientes de tamanho ou adicional)', r.quantidade)
      on conflict (pedido_item_id) do nothing;
    end if;
  end loop;
  perform _insumos_baixar(p_pedido_id, p_loja_id);
end $function$;

drop function public.estoque_regularizar_item(uuid, uuid, uuid, uuid, boolean);
create function public.estoque_regularizar_item(p_loja_id uuid, p_pedido_item_id uuid, p_produto_id uuid, p_usuario uuid default null, p_confirmar boolean default false,
  p_tamanho_id uuid default null, p_opcoes jsonb default null)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_item record;
  v_saldo integer;
  v_controla boolean;
  v_produto text;
  v_ficha boolean;
  v_ing jsonb := '[]'::jsonb;
  v_resolvido uuid;
  v_tamanho uuid;
  v_opcoes jsonb;
  e jsonb;
  r record;
  v_antes numeric(14,3);
  v_depois numeric(14,3);
begin
  select i.id, i.pedido_id, i.produto_id, i.origem_item_id, i.quantidade, p.loja_id, p.origem, p.status, p.integracao_id
    into v_item
    from pedido_itens i join pedidos p on p.id = i.pedido_id where i.id = p_pedido_item_id for update of i;
  if not found or v_item.loja_id <> p_loja_id then raise exception 'item_inexistente'; end if;
  if v_item.origem not in ('ifood', '99food') then raise exception 'pedido_nao_externo'; end if;
  if v_item.status in ('cancelado', 'aguardando_pagamento') then raise exception 'pedido_nao_regularizavel'; end if;

  select nome into v_produto from produtos where id = p_produto_id and loja_id = p_loja_id;
  if not found then raise exception 'produto_de_outra_loja'; end if;

  if exists (select 1 from estoque_regularizacoes where pedido_item_id = p_pedido_item_id) then
    return jsonb_build_object('ja_regularizado', true);
  end if;
  if not exists (select 1 from estoque_sem_vinculo where pedido_item_id = p_pedido_item_id and resolvido_em is null) then
    raise exception 'sem_pendencia';
  end if;

  -- parte já baixada deste item (ficha base): o produto tem que ser o mesmo, senão baixaria duas receitas
  if exists (select 1 from pedido_item_insumos where pedido_item_id = p_pedido_item_id) then
    v_resolvido := coalesce(v_item.produto_id, _item_externo_produto(v_item.pedido_id, p_loja_id, v_item.origem_item_id));
    if v_resolvido is distinct from p_produto_id then raise exception 'produto_diferente'; end if;
  end if;

  v_ficha := exists (select 1 from produto_ficha where produto_id = p_produto_id and ativa);
  if v_ficha then
    e := _escolhas_item_externo(p_pedido_item_id, p_produto_id);
    v_tamanho := coalesce(p_tamanho_id, (e->>'tamanho_id')::uuid);
    v_opcoes := coalesce(p_opcoes, e->'opcoes');
    if v_tamanho is null and (e->>'falta_tamanho')::boolean then raise exception 'escolha_tamanho'; end if;
    if p_opcoes is null and (e->>'falta_opcao')::boolean then raise exception 'escolha_adicionais'; end if;
    if v_tamanho is not null and not exists (select 1 from produto_tamanhos where id = v_tamanho and produto_id = p_produto_id) then
      raise exception 'escolha_invalida';
    end if;
    if jsonb_typeof(v_opcoes) <> 'array' or exists (
      select 1 from jsonb_array_elements(v_opcoes) x
      where coalesce((x->>'quantidade')::int, 1) < 1
         or not exists (select 1 from produto_opcoes po join produto_grupos g on g.id = po.grupo_id where po.id = (x->>'opcao_id')::uuid and g.produto_id = p_produto_id)) then
      raise exception 'escolha_invalida';
    end if;
  end if;

  select saldo into v_saldo from estoque_produtos where produto_id = p_produto_id and loja_id = p_loja_id and ativo for update;
  v_controla := found;

  if v_ficha then
    for r in
      select c.ingrediente_id as id, c.quantidade - coalesce(j.quantidade, 0) as qtd
      from _composicao_ficha(p_produto_id, v_tamanho, v_opcoes, v_item.quantidade) c
      left join pedido_item_insumos j on j.pedido_item_id = p_pedido_item_id and j.ingrediente_id = c.ingrediente_id
      where c.quantidade - coalesce(j.quantidade, 0) > 0
      order by c.ingrediente_id
    loop
      select saldo into v_antes from ingredientes where id = r.id and loja_id = p_loja_id for update;
      if not found then continue; end if;
      v_ing := v_ing || jsonb_build_object('ingrediente', (select nome from ingredientes where id = r.id), 'quantidade', r.qtd, 'saldo_antes', v_antes, 'saldo_depois', v_antes - r.qtd);
      if p_confirmar then
        update ingredientes set saldo = saldo - r.qtd where id = r.id returning saldo into v_depois;
        insert into ingrediente_movimentos (loja_id, ingrediente_id, tipo, delta, saldo_depois, motivo, pedido_id, pedido_item_id, usuario_id)
        values (p_loja_id, r.id, 'regularizacao', -r.qtd, v_depois, 'Regularização de item sem vínculo', v_item.pedido_id, p_pedido_item_id, p_usuario);
      end if;
    end loop;
  end if;

  if not p_confirmar then
    return jsonb_build_object('produto', v_produto, 'quantidade', v_item.quantidade, 'controla_estoque', v_controla,
      'saldo_antes', v_saldo, 'saldo_depois', case when v_controla then v_saldo - v_item.quantidade end, 'ingredientes', v_ing);
  end if;

  if v_controla then
    update estoque_produtos set saldo = saldo - v_item.quantidade where produto_id = p_produto_id returning saldo into v_saldo;
    insert into estoque_movimentos (loja_id, produto_id, tipo, delta, saldo_depois, motivo, pedido_id, pedido_item_id, usuario_id)
    values (p_loja_id, p_produto_id, 'regularizacao', -v_item.quantidade, v_saldo, 'Regularização de item sem vínculo', v_item.pedido_id, p_pedido_item_id, p_usuario);
  end if;
  insert into estoque_regularizacoes (loja_id, pedido_id, pedido_item_id, produto_id, integracao_id, quantidade, saldo_antes, saldo_depois, usuario_id)
  values (p_loja_id, v_item.pedido_id, p_pedido_item_id, p_produto_id, v_item.integracao_id, v_item.quantidade,
          case when v_controla then v_saldo + v_item.quantidade end, case when v_controla then v_saldo end, p_usuario);
  update estoque_sem_vinculo set resolvido_em = now() where pedido_item_id = p_pedido_item_id;
  return jsonb_build_object('regularizado', true, 'saldo_depois', case when v_controla then v_saldo end, 'ingredientes', v_ing);
end $$;
revoke all on function public.estoque_regularizar_item(uuid, uuid, uuid, uuid, boolean, uuid, jsonb) from public, anon, authenticated;
grant execute on function public.estoque_regularizar_item(uuid, uuid, uuid, uuid, boolean, uuid, jsonb) to service_role;

-- extrato com origem 99food (mesmo CSV padrão MesaViva)
alter table public.extrato_lotes drop constraint extrato_lotes_origem_check;
alter table public.extrato_lotes add constraint extrato_lotes_origem_check check (origem in ('ifood', '99food', 'mercado_pago', 'pagbank', 'banco'));
alter table public.extrato_lancamentos drop constraint extrato_lancamentos_origem_check;
alter table public.extrato_lancamentos add constraint extrato_lancamentos_origem_check check (origem in ('ifood', '99food', 'mercado_pago', 'pagbank', 'banco'));
do $p$
declare
  v_def text := pg_get_functiondef('public.extrato_importar(uuid,text,text,text,jsonb,boolean,uuid)'::regprocedure);
  v_velho text := 'p_origem not in (''ifood'',''mercado_pago'',''pagbank'',''banco'')';
begin
  if position(v_velho in v_def) = 0 then raise exception '99food: âncora não encontrada em extrato_importar'; end if;
  execute replace(v_def, v_velho, 'p_origem not in (''ifood'',''99food'',''mercado_pago'',''pagbank'',''banco'')');
end $p$;
