-- Taxa fixa da plataforma (split do Mercado Pago): guardada separada da taxa do gateway.
-- Aplicar ANTES de definir MERCADOPAGO_COMISSAO_CENTAVOS (sem estas colunas o app não cobra comissão).
-- Rollback: _rollback_2026-12-30_comissao_plataforma.sql
begin;

alter table gateway_taxas add column if not exists comissao numeric(10,2) not null default 0 check (comissao >= 0);
alter table transacoes add column if not exists comissao_plataforma numeric(10,2) not null default 0;
alter table transacoes drop column valor_liquido;
alter table transacoes add column valor_liquido numeric(10,2) generated always as (valor - taxa_gateway - comissao_plataforma) stored;

create or replace function registrar_taxa_e_comissao(p_pedido_id uuid, p_taxa numeric, p_comissao numeric)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform 1 from pedidos where id = p_pedido_id for update;
  if not found then raise exception 'Pedido não encontrado.'; end if;
  insert into gateway_taxas (pedido_id, taxa, comissao) values (p_pedido_id, p_taxa, p_comissao) on conflict (pedido_id) do nothing;
  update transacoes t set taxa_gateway = g.taxa, comissao_plataforma = g.comissao, taxa_pendente = false, atualizado_em = now()
    from gateway_taxas g where g.pedido_id = p_pedido_id and t.pedido_id = p_pedido_id;
end $$;

create or replace function _transacoes_antes_de_inserir()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_taxa numeric; v_comissao numeric;
begin
  select taxa, comissao into v_taxa, v_comissao from gateway_taxas where pedido_id = new.pedido_id;
  if found then
    new.taxa_gateway := v_taxa;
    new.comissao_plataforma := v_comissao;
    new.taxa_pendente := false;
  elsif new.gateway = 'mercado_pago' and new.status <> 'cancelado' then
    new.taxa_pendente := true;
  end if;
  select case when estorno_feito_em is not null then 'feito' when estorno_pendente_em is not null then 'pendente' end
    into new.estorno_status from pedidos where id = new.pedido_id;
  return new;
end $$;

revoke all on function registrar_taxa_e_comissao(uuid, numeric, numeric) from public, anon, authenticated;
grant execute on function registrar_taxa_e_comissao(uuid, numeric, numeric) to service_role;
revoke all on function _transacoes_antes_de_inserir() from public, anon, authenticated;

commit;
