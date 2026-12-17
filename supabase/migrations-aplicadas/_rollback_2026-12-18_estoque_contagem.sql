-- Desfaz 2026-12-18_estoque_contagem.sql. Os ajustes já registrados continuam no histórico.
begin;
drop function if exists estoque_contar(uuid, integer, integer, bigint, uuid);
alter table estoque_produtos drop column if exists contado_em, drop column if exists contado_por;
commit;
