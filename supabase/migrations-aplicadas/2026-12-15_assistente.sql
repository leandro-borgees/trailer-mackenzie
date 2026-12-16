-- Assistente de IA do lojista: uso por loja (teto diário e custo) e uso único do botão Confirmar.
-- As duas tabelas são só do servidor (service role): RLS ligada e sem policy.
create table agente_uso (
  id bigint generated always as identity primary key,
  loja_id uuid not null references lojas(id) on delete cascade,
  user_id uuid not null,
  tipo text not null check (tipo in ('mensagem', 'audio')),
  tokens_entrada integer not null default 0,
  tokens_saida integer not null default 0,
  criado_em timestamptz not null default now()
);
create index idx_agente_uso_loja_dia on agente_uso (loja_id, tipo, criado_em);
alter table agente_uso enable row level security;
revoke all on agente_uso from anon, authenticated;

create table agente_confirmacoes (
  id uuid primary key,
  loja_id uuid not null references lojas(id) on delete cascade,
  user_id uuid not null,
  criado_em timestamptz not null default now()
);
create index idx_agente_confirmacoes_loja on agente_confirmacoes (loja_id);
alter table agente_confirmacoes enable row level security;
revoke all on agente_confirmacoes from anon, authenticated;
