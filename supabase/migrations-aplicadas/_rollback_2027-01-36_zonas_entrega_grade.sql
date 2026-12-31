-- Desfaz 2027-01-36_zonas_entrega_grade.sql: volta _entrega_zona/_ponto_em_poligono pro formato de
-- polígono (ver o backup da função anterior em 2027-01-35_zonas_entrega.sql). Zonas pintadas na
-- grade (formato novo) ficam inválidas pro formato antigo: limpe zonas_entrega antes de rodar, se
-- alguma loja já tiver pintado algo.

set local lock_timeout = '5s';

update loja_config set zonas_entrega = '[]'::jsonb where zonas_entrega <> '[]'::jsonb;

drop function if exists _entrega_zona(jsonb, numeric, numeric, numeric, numeric);
drop function if exists _celula_do_ponto(numeric, numeric, numeric, numeric);

create function _ponto_em_poligono(p_pontos jsonb, p_lat numeric, p_lng numeric) returns boolean
language plpgsql immutable set search_path to 'public' as $$
declare
  n int := jsonb_array_length(p_pontos);
  i int; j int;
  yi numeric; xi numeric; yj numeric; xj numeric;
  dentro boolean := false;
begin
  if n < 3 or p_lat is null or p_lng is null then return false; end if;
  j := n - 1;
  for i in 0 .. n - 1 loop
    yi := (p_pontos->i->>0)::numeric; xi := (p_pontos->i->>1)::numeric;
    yj := (p_pontos->j->>0)::numeric; xj := (p_pontos->j->>1)::numeric;
    if (yi > p_lat) is distinct from (yj > p_lat) and p_lng < (xj - xi) * (p_lat - yi) / (yj - yi) + xi then
      dentro := not dentro;
    end if;
    j := i;
  end loop;
  return dentro;
end $$;
revoke all on function _ponto_em_poligono(jsonb, numeric, numeric) from public, anon, authenticated;

create function _entrega_zona(p_zonas jsonb, p_lat numeric, p_lng numeric) returns jsonb
language plpgsql immutable set search_path to 'public' as $$
declare
  z jsonb;
begin
  if jsonb_typeof(p_zonas) <> 'array' or p_lat is null or p_lng is null then return null; end if;
  for z in select * from jsonb_array_elements(p_zonas) loop
    if coalesce((z->>'ativa')::boolean, true)
       and jsonb_typeof(z->'pontos') = 'array' and jsonb_array_length(z->'pontos') >= 3
       and jsonb_typeof(z->'taxa') = 'number' and (z->>'taxa')::numeric >= 0
       and _ponto_em_poligono(z->'pontos', p_lat, p_lng) then
      return jsonb_build_object(
        'nome', z->>'nome', 'taxa', round((z->>'taxa')::numeric, 2),
        'pedido_minimo', case when jsonb_typeof(z->'pedido_minimo') = 'number' and (z->>'pedido_minimo')::numeric between 0 and 10000
                              then round((z->>'pedido_minimo')::numeric, 2) end);
    end if;
  end loop;
  return null;
end $$;
revoke all on function _entrega_zona(jsonb, numeric, numeric) from public, anon, authenticated;

create or replace function criar_pedido_entrega(
  p_cliente_id uuid, p_loja_id uuid, p_itens jsonb, p_gateway text, p_metodo text,
  p_entrega jsonb, p_taxa numeric, p_distancia numeric
) returns uuid
language plpgsql security definer set search_path to 'public' as $$
declare
  v_cfg record;
  v_zona jsonb;
  v_faixa jsonb;
  v_id uuid;
begin
  if p_entrega is null then
    raise exception 'Endereço de entrega ausente.';
  end if;
  select entrega_ativa, faixas_entrega, raio_max_km, zonas_entrega into v_cfg from loja_config where loja_id = p_loja_id for share;
  if found and v_cfg.entrega_ativa then
    v_zona := _entrega_zona(v_cfg.zonas_entrega, nullif(p_entrega->>'lat', '')::numeric, nullif(p_entrega->>'lng', '')::numeric);
    if v_zona is not null then
      if (v_zona->>'taxa')::numeric is distinct from round(coalesce(p_taxa, 0), 2) then
        raise exception 'entrega_regra_mudou';
      end if;
    else
      v_faixa := _entrega_faixa(v_cfg.faixas_entrega, p_distancia);
      if v_faixa is null or p_distancia > coalesce(v_cfg.raio_max_km, p_distancia)
         or (v_faixa->>'taxa')::numeric is distinct from round(coalesce(p_taxa, 0), 2) then
        raise exception 'entrega_regra_mudou';
      end if;
    end if;
  end if;
  v_id := _criar_pedido_core(p_cliente_id, p_loja_id, p_itens, p_gateway, p_metodo, p_entrega, p_taxa, p_distancia);
  if v_zona is not null then
    begin
      insert into pedido_entrega_faixas (pedido_id, loja_id, zona_nome) values (v_id, p_loja_id, v_zona->>'nome');
    exception when others then
      raise warning 'pedido_entrega_faixas: %', sqlerrm;
    end;
  elsif v_faixa is not null then
    begin
      insert into pedido_entrega_faixas (pedido_id, loja_id, de_km, ate_km)
      values (v_id, p_loja_id, (v_faixa->>'de_km')::numeric, (v_faixa->>'ate_km')::numeric);
    exception when others then
      raise warning 'pedido_entrega_faixas: %', sqlerrm;
    end;
  end if;
  return v_id;
end $$;
