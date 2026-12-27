drop trigger pedidos_previsao_agendado on pedidos;
drop function _previsao_do_agendado();
drop function criar_pedido_agendado(uuid, uuid, jsonb, text, text, timestamptz, jsonb, numeric, numeric);
-- loja_aberta_agora: a linha do app.agendado não faz nada sem a função acima; pode ficar
alter table loja_config drop column agendamento_ativo, drop column agendamento_antecedencia_min, drop column agendamento_dias;
