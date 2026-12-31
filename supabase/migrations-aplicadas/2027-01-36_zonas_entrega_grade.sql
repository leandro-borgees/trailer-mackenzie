-- Troca o formato de loja_config.zonas_entrega: de polígono (pontos) pra grade pintada (célula),
-- igual ao pincel do Portal do Parceiro do iFood (ver src/lib/entrega/zonas.ts). Nenhuma zona real
-- de produção usava o formato antigo (não exercitado ainda com endereço de cliente de verdade),
-- então a troca é direta: zonas_entrega vira '[]' pra quem já tinha algo salvo no formato velho.
-- Mesma regra em TS: celulaDoPonto()/zonaDoPonto() em src/lib/entrega/zonas.ts.

set local lock_timeout = '5s';

-- limpa qualquer zona no formato antigo (polígono) antes de trocar a regra que as lê
update loja_config set zonas_entrega = '[]'::jsonb where zonas_entrega <> '[]'::jsonb;

drop function if exists _entrega_zona(jsonb, numeric, numeric);
drop function if exists _ponto_em_poligono(jsonb, numeric, numeric);

-- linha,coluna da célula que contém o ponto, numa grade ancorada em (p_origem_lat, p_origem_lng),
-- mesma regra de celulaDoPonto() em zonas.ts (120 m por célula).
create function _celula_do_ponto(p_origem_lat numeric, p_origem_lng numeric, p_lat numeric, p_lng numeric) returns text
language sql immutable set search_path to 'public' as $$
  select format(
    '%s,%s',
    floor((p_lat - p_origem_lat) * 111320 / 120),
    floor((p_lng - p_origem_lng) * 111320 * cos(radians(p_origem_lat)) / 120)
  )
  where p_origem_lat is not null and p_origem_lng is not null and p_lat is not null and p_lng is not null;
$$;
revoke all on function _celula_do_ponto(numeric, numeric, numeric, numeric) from public, anon, authenticated;

-- primeira zona ativa (na ordem salva) cuja grade contém a célula do ponto, mesma regra de zonaDoPonto().
create function _entrega_zona(p_zonas jsonb, p_origem_lat numeric, p_origem_lng numeric, p_lat numeric, p_lng numeric) returns jsonb
language plpgsql immutable set search_path to 'public' as $$
declare
  z jsonb;
  v_chave text;
begin
  if jsonb_typeof(p_zonas) <> 'array' then return null; end if;
  v_chave := _celula_do_ponto(p_origem_lat, p_origem_lng, p_lat, p_lng);
  if v_chave is null then return null; end if;
  for z in select * from jsonb_array_elements(p_zonas) loop
    if coalesce((z->>'ativa')::boolean, true)
       and jsonb_typeof(z->'celulas') = 'array'
       and jsonb_typeof(z->'taxa') = 'number' and (z->>'taxa')::numeric >= 0
       and (z->'celulas') ? v_chave then
      return jsonb_build_object(
        'nome', z->>'nome', 'taxa', round((z->>'taxa')::numeric, 2),
        'pedido_minimo', case when jsonb_typeof(z->'pedido_minimo') = 'number' and (z->>'pedido_minimo')::numeric between 0 and 10000
                              then round((z->>'pedido_minimo')::numeric, 2) end);
    end if;
  end loop;
  return null;
end $$;
revoke all on function _entrega_zona(jsonb, numeric, numeric, numeric, numeric) from public, anon, authenticated;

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
  v_lat numeric;
  v_lng numeric;
begin
  if p_entrega is null then
    raise exception 'Endereço de entrega ausente.';
  end if;
  -- trava a regra até o fim da transação: ninguém publica outra taxa entre a conferência e o pedido
  select entrega_ativa, faixas_entrega, raio_max_km, zonas_entrega, loja_lat, loja_lng into v_cfg from loja_config where loja_id = p_loja_id for share;
  v_lat := nullif(p_entrega->>'lat', '')::numeric;
  v_lng := nullif(p_entrega->>'lng', '')::numeric;
  if found and v_cfg.entrega_ativa then
    v_zona := _entrega_zona(v_cfg.zonas_entrega, v_cfg.loja_lat::numeric, v_cfg.loja_lng::numeric, v_lat, v_lng);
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
