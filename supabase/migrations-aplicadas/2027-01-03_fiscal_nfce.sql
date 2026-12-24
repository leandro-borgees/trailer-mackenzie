-- Fiscal: emissão de NFC-e pelo Focus NFe. Aditiva.
-- O que identifica a empresa no Focus e os segredos ficam em fiscal_empresas, SÓ service_role:
-- loja_fiscal é gravável pelo admin da loja direto do navegador.
create table fiscal_empresas (
  loja_id uuid primary key references lojas(id) on delete cascade,
  cnpj text not null unique check (cnpj ~ '^[0-9]{14}$'), -- uma empresa do Focus por loja
  focus_empresa_id text,
  token_homologacao text,
  token_producao text,
  csc_producao text,
  id_token_producao text,
  csc_homologacao text,
  id_token_homologacao text,
  certificado_validade date,
  atualizado_em timestamptz not null default now()
);
alter table fiscal_empresas enable row level security;
revoke all on fiscal_empresas from anon, authenticated;
grant all on fiscal_empresas to service_role;

-- padrão usado quando o produto não tem valor próprio; nada é pré-preenchido
alter table loja_fiscal
  add column padrao_cfop text check (padrao_cfop is null or padrao_cfop ~ '^[0-9]{4}$'),
  add column padrao_origem text check (padrao_origem is null or padrao_origem ~ '^[0-8]$'),
  add column padrao_situacao text check (padrao_situacao is null or padrao_situacao ~ '^[0-9]{2,3}$'),
  add column padrao_unidade text check (padrao_unidade is null or char_length(padrao_unidade) between 1 and 6),
  add column padrao_pis text check (padrao_pis is null or padrao_pis ~ '^[0-9]{2}$'),
  add column padrao_cofins text check (padrao_cofins is null or padrao_cofins ~ '^[0-9]{2}$');

alter table produtos
  add column pis_situacao text check (pis_situacao is null or pis_situacao ~ '^[0-9]{2}$'),
  add column cofins_situacao text check (cofins_situacao is null or cofins_situacao ~ '^[0-9]{2}$'),
  add column cest text check (cest is null or cest ~ '^[0-9]{7}$');

create table notas_fiscais (
  id uuid primary key default gen_random_uuid(),
  loja_id uuid not null references lojas(id) on delete cascade,
  pedido_id uuid not null references pedidos(id) on delete restrict, -- nota não some com o pedido
  ambiente text not null check (ambiente in ('homologacao', 'producao')),
  referencia text not null,
  status text not null default 'pendente' check (status in ('pendente', 'processando', 'autorizada', 'rejeitada', 'cancelada')),
  numero text,
  serie text,
  chave text,
  caminho_xml text,
  caminho_danfe text,
  motivo_rejeicao text,
  total numeric(12,2),
  autorizada_em timestamptz,
  cancelada_em timestamptz,
  criado_em timestamptz not null default now(),
  unique (loja_id, referencia)
);
-- uma nota viva por pedido e ambiente: barra clique duplo e duas abas
create unique index notas_fiscais_uma_viva on notas_fiscais (pedido_id, ambiente) where status in ('pendente', 'processando', 'autorizada');
create index notas_fiscais_loja on notas_fiscais (loja_id, criado_em desc);

create table notas_fiscais_eventos (
  id uuid primary key default gen_random_uuid(),
  loja_id uuid not null references lojas(id) on delete cascade,
  nota_id uuid not null references notas_fiscais(id) on delete cascade,
  tipo text not null check (tipo in ('emissao', 'consulta', 'cancelamento', 'erro')),
  payload jsonb,
  criado_em timestamptz not null default now()
);
create index notas_fiscais_eventos_nota on notas_fiscais_eventos (nota_id);

alter table notas_fiscais enable row level security;
alter table notas_fiscais_eventos enable row level security;
create policy notas_fiscais_le on notas_fiscais for select to authenticated using (is_admin_da_loja(loja_id));
create policy notas_eventos_le on notas_fiscais_eventos for select to authenticated using (is_admin_da_loja(loja_id));
revoke all on notas_fiscais, notas_fiscais_eventos from anon, authenticated;
grant select on notas_fiscais, notas_fiscais_eventos to authenticated;
grant all on notas_fiscais, notas_fiscais_eventos to service_role;
