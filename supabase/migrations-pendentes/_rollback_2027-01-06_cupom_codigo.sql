-- Os descontos já dados ficam em pedidos.cupom_desconto.
drop function if exists cupom_codigo_aplicar(uuid, text);
drop function if exists cupom_codigo_consultar(uuid, text, uuid);
drop function if exists _cupom_codigo_recusa(cupom_codigos, uuid);
drop table if exists cupom_codigo_usos;
drop table if exists cupom_codigos;
