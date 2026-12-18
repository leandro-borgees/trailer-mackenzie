-- Recusa se já houver extrato 99food. Restaura as funções de antes (2026-12-24_a e 2026-12-26_a).
do $g$ begin
  if exists (select 1 from public.extrato_lotes where origem = '99food') then raise exception 'há extrato 99food importado'; end if;
end $g$;
delete from public.produto_vinculos_externos where tipo in ('tamanho', 'opcao');

create or replace function public._insumos_baixar_externo(p_pedido_id uuid, p_loja_id uuid)
returns void
language plpgsql
security definer
set search_path to 'public'
as $function$
begin
  insert into pedido_item_insumos (pedido_item_id, ingrediente_id, pedido_id, loja_id, quantidade, custo_unitario, expira_em)
  select i.id, l.ingrediente_id, p_pedido_id, p_loja_id, l.quantidade * i.quantidade, g.custo, now()
  from pedido_itens i
  join produtos p on p.id = _item_externo_produto(i.pedido_id, p_loja_id, i.origem_item_id)
  join produto_ficha f on f.produto_id = p.id and f.ativa
  join ficha_linhas l on l.produto_id = p.id and l.opcao_id is null and l.tamanho_id is null
  join ingredientes g on g.id = l.ingrediente_id
  where i.pedido_id = p_pedido_id
    and not exists (select 1 from ficha_linhas t where t.produto_id = p.id and t.tamanho_id is not null)
  on conflict do nothing;

  insert into estoque_sem_vinculo (loja_id, pedido_id, pedido_item_id, nome, quantidade)
  select p_loja_id, p_pedido_id, i.id, i.nome_produto_no_momento || ' (conferir ingredientes de tamanho ou adicional)', i.quantidade
  from pedido_itens i
  join produtos p on p.id = _item_externo_produto(i.pedido_id, p_loja_id, i.origem_item_id)
  join produto_ficha f on f.produto_id = p.id and f.ativa
  where i.pedido_id = p_pedido_id
    and (exists (select 1 from ficha_linhas t where t.produto_id = p.id and t.tamanho_id is not null)
         or (i.opcoes is not null and exists (select 1 from ficha_linhas t where t.produto_id = p.id and t.opcao_id is not null)))
  on conflict (pedido_item_id) do nothing;

  perform _insumos_baixar(p_pedido_id, p_loja_id);
end $function$;

drop function public.estoque_regularizar_item(uuid, uuid, uuid, uuid, boolean, uuid, jsonb);
create or replace function public.estoque_regularizar_item(p_loja_id uuid, p_pedido_item_id uuid, p_produto_id uuid, p_usuario uuid default null, p_confirmar boolean default false)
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
  r record;
  v_antes numeric(14,3);
  v_depois numeric(14,3);
begin
  select i.id, i.pedido_id, i.quantidade, i.opcoes, p.loja_id, p.origem, p.status, p.integracao_id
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

  v_ficha := exists (select 1 from produto_ficha where produto_id = p_produto_id and ativa);
  -- tamanho ou adicional com ficha: não sabemos a composição certa deste item
  if v_ficha and (exists (select 1 from ficha_linhas where produto_id = p_produto_id and tamanho_id is not null)
     or (coalesce(v_item.opcoes, '[]'::jsonb) not in ('[]'::jsonb, 'null'::jsonb) and exists (select 1 from ficha_linhas where produto_id = p_produto_id and opcao_id is not null))) then
    raise exception 'ficha_com_variacao';
  end if;

  select saldo into v_saldo from estoque_produtos where produto_id = p_produto_id and loja_id = p_loja_id and ativo for update;
  v_controla := found;

  if v_ficha then
    for r in
      select l.ingrediente_id as id, sum(l.quantidade) * v_item.quantidade as qtd
      from ficha_linhas l
      where l.produto_id = p_produto_id and l.opcao_id is null and l.tamanho_id is null
      group by l.ingrediente_id order by l.ingrediente_id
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
revoke all on function public.estoque_regularizar_item(uuid, uuid, uuid, uuid, boolean) from public, anon, authenticated;
grant execute on function public.estoque_regularizar_item(uuid, uuid, uuid, uuid, boolean) to service_role;
drop function public._escolhas_item_externo(uuid, uuid);
drop function public._composicao_ficha(uuid, uuid, jsonb, integer);

alter table public.extrato_lotes drop constraint extrato_lotes_origem_check;
alter table public.extrato_lotes add constraint extrato_lotes_origem_check check (origem in ('ifood', 'mercado_pago', 'pagbank', 'banco'));
alter table public.extrato_lancamentos drop constraint extrato_lancamentos_origem_check;
alter table public.extrato_lancamentos add constraint extrato_lancamentos_origem_check check (origem in ('ifood', 'mercado_pago', 'pagbank', 'banco'));
do $p$
declare v_def text := pg_get_functiondef('public.extrato_importar(uuid,text,text,text,jsonb,boolean,uuid)'::regprocedure);
begin
  execute replace(v_def, 'p_origem not in (''ifood'',''99food'',''mercado_pago'',''pagbank'',''banco'')', 'p_origem not in (''ifood'',''mercado_pago'',''pagbank'',''banco'')');
end $p$;
