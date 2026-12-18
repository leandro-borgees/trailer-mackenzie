-- Recusa se já houver lote com conta. Depois de rodar, reaplicar a função extrato_importar de 2026-12-23.
do $g$ begin
  if exists (select 1 from public.extrato_lotes where integracao_id is not null) then raise exception 'há extrato importado por conta'; end if;
end $g$;
drop function public.extrato_importar(uuid, text, text, text, jsonb, boolean, uuid);
drop index public.uq_extrato_lotes_hash;
create unique index uq_extrato_lotes_hash on public.extrato_lotes (loja_id, origem, arquivo_hash) where desfeito_em is null;
drop index public.uq_extrato_lanc_id_externo;
create unique index uq_extrato_lanc_id_externo on public.extrato_lancamentos (loja_id, origem, id_externo) where id_externo is not null and desfeito_em is null;
alter table public.extrato_lotes drop column integracao_id;
alter table public.extrato_lancamentos drop column integracao_id;
