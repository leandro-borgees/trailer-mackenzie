-- Desfaz 2026-12-20_promocoes_margem.sql. Apaga custos cadastrados, simulações salvas e o vínculo venda-promoção.
begin;
drop trigger if exists pedido_itens_vincular_promocao on pedido_itens;
drop function if exists _promocao_vincular_item();
drop function if exists promocao_resultados(uuid, timestamptz, timestamptz);
drop function if exists promocao_comparativo(uuid, uuid, timestamptz, timestamptz);
drop table if exists pedido_item_promocoes, promocao_rascunhos, produto_custos;
commit;
