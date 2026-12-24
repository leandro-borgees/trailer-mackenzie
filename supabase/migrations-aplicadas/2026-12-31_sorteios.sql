-- Sorteios entre clientes. A lista de participantes fica congelada junto com o ganhador.
create table sorteios (
  id uuid primary key default gen_random_uuid(),
  loja_id uuid not null references lojas(id) on delete cascade,
  chave uuid not null,
  premio text not null check (char_length(premio) between 2 and 120),
  inicio date not null,
  fim date not null check (fim >= inicio),
  regras jsonb not null,
  autorizacao text,
  participantes jsonb not null,
  total_chances integer not null check (total_chances > 0),
  numero_sorteado integer not null check (numero_sorteado between 1 and total_chances),
  ganhador_id uuid not null,
  ganhador_nome text not null,
  ganhador_celular text,
  entregue_em timestamptz,
  criado_por uuid,
  criado_em timestamptz not null default now(),
  unique (loja_id, chave)
);
create index sorteios_loja on sorteios (loja_id, criado_em desc);
alter table sorteios enable row level security;
create policy sorteios_admin_le on sorteios for select to authenticated using (is_admin_da_loja(loja_id));
-- escrita só pelo servidor (service_role): o painel não altera ganhador nem lista
revoke all on sorteios from anon, authenticated;
grant select on sorteios to authenticated;
grant all on sorteios to service_role;
