-- Reverte _celula_do_ponto para 120 m por célula (ver 2027-01-36_zonas_entrega_grade.sql).
create or replace function _celula_do_ponto(p_origem_lat numeric, p_origem_lng numeric, p_lat numeric, p_lng numeric) returns text
language sql immutable set search_path to 'public' as $$
  select format(
    '%s,%s',
    floor((p_lat - p_origem_lat) * 111320 / 120),
    floor((p_lng - p_origem_lng) * 111320 * cos(radians(p_origem_lat)) / 120)
  )
  where p_origem_lat is not null and p_origem_lng is not null and p_lat is not null and p_lng is not null;
$$;
revoke all on function _celula_do_ponto(numeric, numeric, numeric, numeric) from public, anon, authenticated;
