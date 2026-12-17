-- Desfaz a Fase 8 (partes B e A, nessa ordem). Apaga ingredientes, fichas e movimentações de ingredientes.
-- Publique antes o código anterior à fase.
begin;
set local lock_timeout = '5s';

do $rb$
declare
  p record;
  v_def text;
begin
  if to_regprocedure('public._insumos_falta(uuid,uuid)') is null then return; end if; -- parte B nunca aplicada
  for p in
    select * from (values
      ('public._criar_pedido_core(uuid,uuid,jsonb,text,text,jsonb,numeric,numeric)',
       $a$  perform 1 from ingredientes g
    where g.id in (
      select l.ingrediente_id from ficha_linhas l join produto_ficha f on f.produto_id = l.produto_id and f.ativa
      where l.loja_id = p_loja_id and l.produto_id in (
        select (x->>'produto_id')::uuid from jsonb_array_elements(p_itens) x where (x->>'produto_id') ~ v_uuid_regex
      )
    )
    order by g.id
    for update;

$a$, ''),
      ('public._criar_pedido_core(uuid,uuid,jsonb,text,text,jsonb,numeric,numeric)', $a$'opcao_id', v_opcao.id, 'nome', v_opcao.nome,$a$, $b$'nome', v_opcao.nome,$b$),
      ('public._criar_pedido_core(uuid,uuid,jsonb,text,text,jsonb,numeric,numeric)', $a$produto_id, tamanho_id, nome_produto_no_momento,$a$, $b$produto_id, nome_produto_no_momento,$b$),
      ('public._criar_pedido_core(uuid,uuid,jsonb,text,text,jsonb,numeric,numeric)', $a$case when (v_item->>'tamanho_id') is not null then v_tamanho.id end, v_produto.nome,$a$, $b$v_produto.nome,$b$),
      ('public._estoque_falta(uuid,uuid)', $a$_insumos_falta(p_pedido_id, p_loja_id) or v_falta$a$, 'v_falta'),
      ('public._estoque_ao_mudar_status()', $a$  if new.status <> 'cancelado' and new.origem = 'proprio' then
    perform _insumos_baixar(new.id, new.loja_id);
  end if;
  delete from estoque_reservas$a$, $b$  delete from estoque_reservas$b$),
      ('public._estoque_baixar_externo(uuid,uuid)', $a$perform _insumos_baixar_externo(p_pedido_id, p_loja_id);
  if$a$, 'if'),
      ('public._estoque_baixar_externo(uuid,uuid)', $a$ or exists (select 1 from produto_ficha where loja_id = p_loja_id and ativa)$a$, ''),
      ('public._estoque_99food_ao_aceitar()', $a$    insert into estoque_sem_vinculo (loja_id, pedido_id, pedido_item_id, nome, quantidade)
      select new.loja_id, new.id, i.id, i.nome_produto_no_momento || ' (conferir ingredientes)', i.quantidade from pedido_itens i
      join produto_ficha f on f.produto_id = i.produto_id and f.ativa
      where i.pedido_id = new.id on conflict (pedido_item_id) do nothing;
$a$, ''),
      ('public._estoque_99food_ao_aceitar()', $a$ or exists (select 1 from produto_ficha where loja_id = new.loja_id and ativa)$a$, '')
    ) t(funcao, de, para)
  loop
    v_def := replace(pg_get_functiondef(p.funcao::regprocedure), chr(13), '');
    execute replace(v_def, replace(p.de, chr(13), ''), replace(p.para, chr(13), ''));
  end loop;
end $rb$;

create or replace function public.estoque_liberar_reserva(p_pedido_id uuid)
returns void language sql security definer set search_path to 'public' as $$
  delete from estoque_reservas r
  using pedidos p
  where r.pedido_id = p_pedido_id and p.id = r.pedido_id and p.status = 'aguardando_pagamento';
$$;

drop trigger if exists pedido_itens_reservar_insumos on pedido_itens;
drop trigger if exists pedidos_insumos_pendente on pedidos;
drop trigger if exists estoque_produtos_exclui_ficha on estoque_produtos;
drop function if exists _insumos_reservar_item(), _insumos_ao_ficar_pendente(), _insumos_exclusividade(),
  _insumos_falta(uuid, uuid), _insumos_baixar(uuid, uuid), _insumos_baixar_externo(uuid, uuid),
  insumos_indisponiveis(uuid), insumos_resolver_cancelamento(uuid, text), produto_controle_definir(uuid, text, integer),
  ficha_salvar(uuid, jsonb), ingrediente_movimentar(uuid, text, numeric, text, integer, text, uuid, numeric),
  ingrediente_remover(uuid), ingrediente_salvar(uuid, uuid, text, text, numeric, numeric, numeric),
  _insumo_reservado(uuid, uuid), _insumo_fator(text, text);
drop table if exists pedido_item_insumos, produto_ficha, ficha_linhas, ingrediente_movimentos, ingredientes;
alter table pedido_itens drop column if exists tamanho_id;
commit;
