-- Desfaz 2026-12-30_comissao_plataforma.sql. ATENÇÃO: apaga o histórico de comissão (o líquido volta a ignorá-la).
-- Desligar a env MERCADOPAGO_COMISSAO_CENTAVOS antes.
begin;

create or replace function _transacoes_antes_de_inserir()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_taxa numeric;
begin
  select taxa into v_taxa from gateway_taxas where pedido_id = new.pedido_id;
  if found then
    new.taxa_gateway := v_taxa;
    new.taxa_pendente := false;
  elsif new.gateway = 'mercado_pago' and new.status <> 'cancelado' then
    new.taxa_pendente := true;
  end if;
  select case when estorno_feito_em is not null then 'feito' when estorno_pendente_em is not null then 'pendente' end
    into new.estorno_status from pedidos where id = new.pedido_id;
  return new;
end $$;
revoke all on function _transacoes_antes_de_inserir() from public, anon, authenticated;

drop function if exists registrar_taxa_e_comissao(uuid, numeric, numeric);
alter table transacoes drop column valor_liquido;
alter table transacoes drop column if exists comissao_plataforma;
alter table transacoes add column valor_liquido numeric(10,2) generated always as (valor - taxa_gateway) stored;
alter table gateway_taxas drop column if exists comissao;

commit;
