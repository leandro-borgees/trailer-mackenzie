-- Aplicada em 29/12/2026 (produção, projeto "Trailer Vila Mackenzie").
-- Relatório de limitações da migração BigDim->TeiFood (29/12/2026), item 7:
-- cadastro manual de cliente não tinha campo de endereço (ia tudo em observações).
alter table clientes_manuais add column endereco text;
