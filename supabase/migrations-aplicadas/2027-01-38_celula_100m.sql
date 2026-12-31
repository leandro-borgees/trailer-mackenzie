-- Célula da grade de pintura: 110 m -> 100 m (retorno do dono: "célula de ~100-150 m com pincel
-- preciso", pintar um condomínio ou um lado da avenida tem que ser possível). Nenhuma zona real
-- continua pintada em nenhuma loja (confirmado antes desta migration, igual na 2027-01-37): não há
-- dado pra converter, só troca a constante, igual em src/lib/entrega/zonas.ts (TAMANHO_CELULA_M).
-- Mesma regra em SQL: _celula_do_ponto().

set local lock_timeout = '5s';

create or replace function _celula_do_ponto(p_origem_lat numeric, p_origem_lng numeric, p_lat numeric, p_lng numeric) returns text
language sql immutable set search_path to 'public' as $$
  select format(
    '%s,%s',
    floor((p_lat - p_origem_lat) * 111320 / 100),
    floor((p_lng - p_origem_lng) * 111320 * cos(radians(p_origem_lat)) / 100)
  )
  where p_origem_lat is not null and p_origem_lng is not null and p_lat is not null and p_lng is not null;
$$;
revoke all on function _celula_do_ponto(numeric, numeric, numeric, numeric) from public, anon, authenticated;
