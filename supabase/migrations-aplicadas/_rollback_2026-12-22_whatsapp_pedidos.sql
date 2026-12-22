-- Desfaz 2026-12-22_whatsapp_pedidos.sql. Os pedidos criados pelo WhatsApp continuam (só perdem a marca do canal)
-- e os clientes técnicos em auth.users/perfis também (pedidos apontam pra eles).
drop function whatsapp_limpar_expirados();
drop function whatsapp_criar_pedido(uuid, integer, numeric, uuid);
drop function whatsapp_cotar(uuid);
drop function _whatsapp_gerar_pedido(uuid);
drop function whatsapp_reservar_uso(uuid, text, integer, bigint);
drop function whatsapp_destravar(uuid, uuid);
drop function whatsapp_travar(uuid, uuid, integer);
drop function whatsapp_receber_mensagem(uuid, text, text, text, text, text, text, text);
drop table whatsapp_uso;
drop table whatsapp_rascunhos;
drop table whatsapp_mensagens;
drop table whatsapp_conversas;
drop function _whatsapp_rascunho_versao();
alter table pedidos drop column canal;
