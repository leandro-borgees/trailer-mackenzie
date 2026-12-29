-- Aplicada em 29/12/2026 (produção, projeto "Trailer Vila Mackenzie").
-- Relatório "O que o Leandro precisa criar para trazer os dados do BigDim" (29/12/2026):
-- histórico de pedidos importado precisa guardar frete e desconto separados do valor dos
-- produtos (hoje só havia valor_total, calculado como soma dos itens). Default 0 pra não quebrar
-- lote já importado.
alter table pedidos_importados add column frete numeric(10,2) not null default 0;
alter table pedidos_importados add column desconto numeric(10,2) not null default 0;
