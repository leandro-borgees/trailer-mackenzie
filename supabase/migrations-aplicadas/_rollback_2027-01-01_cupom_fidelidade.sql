-- A coluna pedidos.cupom_desconto fica (a view depende dela e guarda o histórico).
drop trigger if exists pedidos_fidelidade on pedidos;
drop function if exists _fidelidade_ao_retirar();
drop function if exists cupom_aplicar(uuid, uuid);
drop function if exists cupom_soltar(uuid);
drop function if exists cupom_disponivel(uuid);
drop function if exists _cupom_livre(uuid);
drop table if exists fidelidade_contados, cupons, fidelidade_regras;
