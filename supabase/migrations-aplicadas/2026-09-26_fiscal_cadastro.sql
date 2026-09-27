-- FISCAL (fase 1: cadastro). Guarda os dados da empresa e os dados fiscais dos
-- produtos que a nota fiscal vai precisar. NÃO há emissão ainda.
-- Regras: nada aqui é pré-preenchido (NCM, CFOP, CST/CSOSN e alíquotas são
-- informados pelo lojista/contador) e nenhum segredo é guardado (certificado
-- digital, senha e CSC ficam fora desta tabela).
create table loja_fiscal (
  loja_id uuid primary key references lojas(id),
  razao_social text,
  nome_fantasia text,
  cnpj text,
  inscricao_estadual text,
  regime_tributario text
    check (regime_tributario in ('mei', 'simples_nacional', 'simples_nacional_excesso', 'regime_normal')),
  cep text,
  logradouro text,
  numero text,
  complemento text,
  bairro text,
  municipio text,
  uf text check (uf is null or length(uf) = 2),
  ambiente text not null default 'homologacao' check (ambiente in ('homologacao', 'producao')),
  atualizado_em timestamptz not null default now()
);

alter table loja_fiscal enable row level security;

create policy "loja_fiscal: admin da loja gerencia" on loja_fiscal
  for all using (is_admin_da_loja(loja_id)) with check (is_admin_da_loja(loja_id));

-- Dados fiscais por produto (todos opcionais, sem valor padrão).
alter table produtos
  add column ncm text,
  add column cfop text,
  add column unidade_comercial text,
  add column origem_mercadoria text,
  add column cst_csosn text;
