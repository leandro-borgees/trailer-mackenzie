drop trigger pedidos_cashback on pedidos;
drop function _cashback_ao_retirar(), cashback_aplicar(uuid), cashback_saldo(uuid), _cashback_saldo(uuid, uuid);
drop table cashback_usos, cashback_creditos, cashback_regras;
