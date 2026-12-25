drop function if exists pedido_motivo_cancelamento(uuid, text);
drop table if exists pedido_cancelamentos;
notify pgrst, 'reload schema';
