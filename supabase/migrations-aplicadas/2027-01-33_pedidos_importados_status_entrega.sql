-- Aplicada em 29/12/2026 (produção, projeto "Trailer Vila Mackenzie").
-- Relatório "O que o Leandro precisa criar para trazer os dados do BigDim" (29/12/2026):
-- histórico de pedidos importado precisa guardar status (concluído/cancelado) e endereço de
-- entrega. Cancelado nunca conta como venda em Relatórios (ver getHistoricoImportadoParaRelatorio),
-- mas segue visível no histórico do cliente.
alter table pedidos_importados add column cancelado boolean not null default false;
alter table pedidos_importados add column endereco_entrega text;
