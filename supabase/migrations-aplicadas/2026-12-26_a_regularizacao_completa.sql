-- APLICADA em 2026-12-18. 1) cancelamento de pedido regularizado devolve o estoque; 2) regularizar produto com ficha técnica (só ficha base).
-- Depende de 2026-12-25 (C). Rollback: _rollback_2026-12-26_a_regularizacao_completa.sql
set local lock_timeout = '5s';

-- patch pontual na função viva: a quantidade a resolver é a soma de venda + regularização
do $p$
declare
  v_def text := pg_get_functiondef('public.estoque_resolver_cancelamento(uuid,uuid,text)'::regprocedure);
  v_velho text := 'select -delta into v_qtd from estoque_movimentos where pedido_id = p_pedido_id and produto_id = p_produto_id and tipo = ''venda'';';
begin
  if position(v_velho in v_def) = 0 then raise exception 'regularizacao: âncora não encontrada em estoque_resolver_cancelamento'; end if;
  execute replace(v_def, v_velho, 'select sum(-delta)::int into v_qtd from estoque_movimentos where pedido_id = p_pedido_id and produto_id = p_produto_id and tipo in (''venda'', ''regularizacao'');');
end $p$;

alter table public.ingrediente_movimentos add column pedido_item_id uuid references public.pedido_itens(id) on delete cascade;
alter table public.ingrediente_movimentos drop constraint ingrediente_movimentos_tipo_check;
alter table public.ingrediente_movimentos add constraint ingrediente_movimentos_tipo_check
  check (tipo in ('inicial', 'entrada', 'perda', 'ajuste', 'venda', 'retorno', 'perda_cancelamento', 'regularizacao'));
drop index public.uq_ingrediente_mov_pedido;
create unique index uq_ingrediente_mov_pedido on public.ingrediente_movimentos (pedido_id, ingrediente_id, tipo)
  where pedido_id is not null and tipo <> 'regularizacao';
create unique index uq_ingrediente_mov_regularizacao on public.ingrediente_movimentos (pedido_item_id, ingrediente_id) where tipo = 'regularizacao';

create or replace function public.insumos_resolver_cancelamento(p_pedido_id uuid, p_destino text) returns void
language plpgsql security definer set search_path to 'public' as $$
declare
  v_loja uuid;
  r record;
  v_saldo numeric(14,3);
begin
  select loja_id into v_loja from pedidos where id = p_pedido_id and status = 'cancelado' for update;
  if v_loja is null or not coalesce(is_admin_da_loja(v_loja), false) then raise exception 'Pedido cancelado não encontrado.'; end if;
  if p_destino is null or p_destino not in ('retorno', 'perda') then raise exception 'Destino inválido.'; end if;
  for r in
    select m.ingrediente_id, sum(-m.delta) as qtd from ingrediente_movimentos m
    where m.pedido_id = p_pedido_id and m.tipo in ('venda', 'regularizacao')
      and not exists (select 1 from ingrediente_movimentos x where x.pedido_id = p_pedido_id and x.ingrediente_id = m.ingrediente_id and x.tipo in ('retorno','perda_cancelamento'))
    group by m.ingrediente_id order by m.ingrediente_id
  loop
    select saldo into v_saldo from ingredientes where id = r.ingrediente_id for update;
    if p_destino = 'retorno' then
      update ingredientes set saldo = saldo + r.qtd where id = r.ingrediente_id returning saldo into v_saldo;
      insert into ingrediente_movimentos (loja_id, ingrediente_id, tipo, delta, saldo_depois, motivo, pedido_id, usuario_id)
      values (v_loja, r.ingrediente_id, 'retorno', r.qtd, v_saldo, 'Pedido cancelado: voltou ao estoque', p_pedido_id, auth.uid());
    else
      insert into ingrediente_movimentos (loja_id, ingrediente_id, tipo, delta, saldo_depois, motivo, pedido_id, usuario_id)
      values (v_loja, r.ingrediente_id, 'perda_cancelamento', 0, v_saldo, 'Pedido cancelado: perda', p_pedido_id, auth.uid());
    end if;
  end loop;
end $$;

-- A ficha é baixada direto no livro (sem copiar pra pedido_item_insumos), pra um reprocessamento do pedido não baixar de novo.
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
