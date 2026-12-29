-- Aplicada em 29/12/2026 (produção, projeto "Trailer Vila Mackenzie").
-- Relatório "O que o Leandro precisa criar para trazer os dados do BigDim" (29/12/2026):
-- cadastro manual / importação de clientes precisa aceitar CPF e data de nascimento quando o lojista tiver.
-- Sem validação de dígito verificador: é dado trazido de outro sistema, só texto livre.
alter table clientes_manuais add column cpf text;
alter table clientes_manuais add column data_nascimento date;
