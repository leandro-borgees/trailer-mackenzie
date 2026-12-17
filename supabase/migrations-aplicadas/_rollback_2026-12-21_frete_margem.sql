-- Desfaz 2026-12-21_frete_margem.sql. Apaga custos de entrega, faixas gravadas e o histórico de alterações.
-- O pedido_minimo por faixa que já tiver sido publicado fica no jsonb, sem efeito.
begin;
set local lock_timeout = '5s';

do $$
declare
  v_def text := pg_get_functiondef('public._criar_pedido_core(uuid,uuid,jsonb,text,text,jsonb,numeric,numeric)'::regprocedure);
  v_extra text := ' v_minimo := coalesce(_entrega_minimo(p_loja_id, p_distancia, v_minimo), v_minimo);';
begin
  if position(v_extra in v_def) = 0 then raise exception '_criar_pedido_core não está como esperado'; end if;
  execute replace(v_def, v_extra, '');
end $$;

create or replace function criar_pedido_entrega(
  p_cliente_id uuid, p_loja_id uuid, p_itens jsonb, p_gateway text, p_metodo text,
  p_entrega jsonb, p_taxa numeric, p_distancia numeric
) returns uuid
language plpgsql security definer set search_path to 'public' as $$
begin
  if p_entrega is null then
    raise exception 'Endereço de entrega ausente.';
  end if;
  return _criar_pedido_core(p_cliente_id, p_loja_id, p_itens, p_gateway, p_metodo, p_entrega, p_taxa, p_distancia);
end $$;

drop function entrega_analise(uuid, timestamptz, timestamptz);
drop function entrega_publicar_faixa(uuid, numeric, numeric, numeric, jsonb, numeric);
drop trigger loja_config_registrar_regra_entrega on loja_config;
drop function _entrega_registrar_alteracao();
drop trigger pedido_itens_snapshot_custo_entrega on pedido_itens;
drop function _entrega_snapshot_custo_item();
drop table entrega_regra_alteracoes, pedido_item_custos, entrega_custos_referencia, pedido_entrega_custos, pedido_entrega_faixas;
drop function _entrega_minimo(uuid, numeric, numeric);
drop function _entrega_faixa(jsonb, numeric);

commit;
