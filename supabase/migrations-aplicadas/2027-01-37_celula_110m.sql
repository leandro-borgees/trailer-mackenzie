-- Célula da grade de pintura: 120 m -> 110 m (pintura mais legível, pedido do dono depois do
-- visual tipo Google Maps). Nenhuma zona real continua pintada em nenhuma loja (confirmado antes
-- desta migration: select loja_id from loja_config where zonas_entrega <> '[]' -> vazio), então
-- não há dado pra converter: só troca a constante, igual em src/lib/entrega/zonas.ts
-- (TAMANHO_CELULA_M). Mesma regra em SQL: _celula_do_ponto().

set local lock_timeout = '5s';

create or replace function _celula_do_ponto(p_origem_lat numeric, p_origem_lng numeric, p_lat numeric, p_lng numeric) returns text
language sql immutable set search_path to 'public' as $$
  select format(
    '%s,%s',
    floor((p_lat - p_origem_lat) * 111320 / 110),
    floor((p_lng - p_origem_lng) * 111320 * cos(radians(p_origem_lat)) / 110)
  )
  where p_origem_lat is not null and p_origem_lng is not null and p_lat is not null and p_lng is not null;
$$;
revoke all on function _celula_do_ponto(numeric, numeric, numeric, numeric) from public, anon, authenticated;
