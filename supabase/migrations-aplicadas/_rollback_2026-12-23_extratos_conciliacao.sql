-- Desfaz a Fase 9 (extratos e conciliação). Apaga os extratos importados, vínculos e anotações.
begin;
drop function if exists extrato_importar(uuid, text, text, text, jsonb, boolean);
drop function if exists extrato_desfazer(uuid, text);
drop function if exists extrato_vincular(uuid, uuid, text, text);
drop function if exists extrato_desvincular(uuid, text);
drop function if exists extrato_revisar(uuid, text, text);
drop table if exists extrato_revisoes, extrato_vinculos, extrato_lancamentos, extrato_lotes;
commit;
