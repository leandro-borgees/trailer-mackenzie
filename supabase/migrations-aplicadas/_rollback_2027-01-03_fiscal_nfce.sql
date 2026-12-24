drop table if exists notas_fiscais_eventos, notas_fiscais, fiscal_empresas;
alter table loja_fiscal drop column padrao_cfop, drop column padrao_origem, drop column padrao_situacao, drop column padrao_unidade, drop column padrao_pis, drop column padrao_cofins;
alter table produtos drop column pis_situacao, drop column cofins_situacao, drop column cest;
