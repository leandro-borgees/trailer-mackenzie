-- Desfaz 2026-12-23_whatsapp_fase2.sql. Rodar ANTES do rollback da fase 1.
set local lock_timeout = '5s';
drop trigger if exists whatsapp_pedidos_pago on pedidos;
drop function if exists _whatsapp_avisar_pago();
drop function if exists whatsapp_reservar_cobranca(uuid, text);
drop function if exists whatsapp_reivindicar_avisos(integer);
drop function if exists whatsapp_registrar_eco(uuid, text, text, text, text);
drop function if exists whatsapp_definir_atendimento(uuid, uuid, boolean);
drop table if exists whatsapp_avisos, whatsapp_cobrancas, whatsapp_numeros_secretos, whatsapp_numeros;
