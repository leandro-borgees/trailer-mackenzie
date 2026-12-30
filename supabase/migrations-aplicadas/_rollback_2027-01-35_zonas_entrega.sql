-- Desfaz 2027-01-35_zonas_entrega.sql: volta criar_pedido_entrega pra versão sem zona, remove as
-- colunas/funções novas. de_km/ate_km voltam not null só se nenhum pedido_entrega_faixas tiver zona_nome
-- preenchido (senão a volta falha de propósito: avise antes de rodar).

set local lock_timeout = '5s';

create or replace function criar_pedido_entrega(
  p_cliente_id uuid, p_loja_id uuid, p_itens jsonb, p_gateway text, p_metodo text,
  p_entrega jsonb, p_taxa numeric, p_distancia numeric
) returns uuid
language plpgsql security definer set search_path to 'public' as $$
declare
  v_cfg record;
  v_faixa jsonb;
  v_id uuid;
begin
  if p_entrega is null then
    raise exception 'Endereço de entrega ausente.';
  end if;
  select entrega_ativa, faixas_entrega, raio_max_km into v_cfg from loja_config where loja_id = p_loja_id for share;
  if found and v_cfg.entrega_ativa then
    v_faixa := _entrega_faixa(v_cfg.faixas_entrega, p_distancia);
    if v_faixa is null or p_distancia > coalesce(v_cfg.raio_max_km, p_distancia)
       or (v_faixa->>'taxa')::numeric is distinct from round(coalesce(p_taxa, 0), 2) then
      raise exception 'entrega_regra_mudou';
    end if;
  end if;
  v_id := _criar_pedido_core(p_cliente_id, p_loja_id, p_itens, p_gateway, p_metodo, p_entrega, p_taxa, p_distancia);
  if v_faixa is not null then
    begin
      insert into pedido_entrega_faixas (pedido_id, loja_id, de_km, ate_km)
      values (v_id, p_loja_id, (v_faixa->>'de_km')::numeric, (v_faixa->>'ate_km')::numeric);
    exception when others then
      raise warning 'pedido_entrega_faixas: %', sqlerrm;
    end;
  end if;
  return v_id;
end $$;

alter table pedido_entrega_faixas drop column zona_nome;
alter table pedido_entrega_faixas alter column de_km set not null;
alter table pedido_entrega_faixas alter column ate_km set not null;

drop function if exists _entrega_zona(jsonb, numeric, numeric);
drop function if exists _ponto_em_poligono(jsonb, numeric, numeric);
alter table loja_config drop column zonas_entrega;
