-- Anúncios na Meta: conexão da loja (token) e campanhas criadas pelo painel. Só o servidor (service_role) lê e grava.
create table meta_ads_conexoes (
  loja_id uuid primary key references lojas(id) on delete cascade,
  access_token text not null,
  expira_em timestamptz,
  conta_id text,
  conta_nome text,
  pagina_id text,
  pagina_nome text,
  criado_em timestamptz not null default now()
);

create table meta_ads_campanhas (
  id uuid primary key default gen_random_uuid(),
  loja_id uuid not null references lojas(id) on delete cascade,
  nome text not null,
  campanha_id text not null,
  conjunto_id text not null,
  anuncio_id text not null,
  orcamento_dia numeric(10,2) not null check (orcamento_dia > 0),
  dias int not null check (dias > 0),
  ativa boolean not null default false,
  criado_em timestamptz not null default now()
);
create index on meta_ads_campanhas (loja_id, criado_em desc);

alter table meta_ads_conexoes enable row level security;
alter table meta_ads_campanhas enable row level security;
revoke all on meta_ads_conexoes, meta_ads_campanhas from anon, authenticated;
