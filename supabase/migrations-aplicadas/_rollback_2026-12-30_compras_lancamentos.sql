begin;
drop function if exists compra_salvar(uuid, uuid, uuid, date, text, jsonb);
drop function if exists compra_receber(uuid, boolean, date, boolean);
drop function if exists compra_cancelar(uuid);
drop table if exists lancamentos, compra_itens, compras, fornecedores;
commit;
