-- Aplicada em 29/12/2026 (produção, projeto "Trailer Vila Mackenzie").
-- Relatório TeiFood x BigDim (29/12/2026), item 4: o lojista não conseguia reordenar
-- categorias, produtos nem grupos de complementos. Produto_grupos.ordem já existia.
-- Guarda a ordem escolhida pelo lojista; null/ausente = continua no comportamento
-- padrão de hoje (categorias: padrão + criação; produtos: mais vendido primeiro).
alter table produtos add column ordem integer;
alter table loja_config add column ordem_categorias jsonb;
