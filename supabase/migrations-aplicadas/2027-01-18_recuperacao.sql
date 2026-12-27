-- Recuperação de cliente sumido: notificação (e cupom pessoal, se a loja quiser) pra quem parou de pedir.
create table recuperacao_regras (
  loja_id uuid primary key references lojas(id) on delete cascade,
  ativa boolean not null default false,
  dias int not null default 30 check (dias between 15 and 150),
  cupom_valor numeric(10,2) not null default 0 check (cupom_valor between 0 and 200),
  minimo_produtos numeric(10,2) not null default 0 check (minimo_produtos >= 0),
  mensagem text not null default 'Oi, {nome}! Faz tempo que você não pede com a gente.' check (char_length(mensagem) between 5 and 180)
);
-- uma vez por sumiço: a chave inclui o último pedido do cliente
create table recuperacao_envios (
  loja_id uuid not null references lojas(id) on delete cascade,
  cliente_id uuid not null references perfis(id) on delete cascade,
  ultimo_pedido_em timestamptz not null,
  enviado_em timestamptz not null default now(),
  primary key (loja_id, cliente_id, ultimo_pedido_em)
);
alter table cupons add column origem text not null default 'fidelidade' check (origem in ('fidelidade', 'recuperacao'));

alter table recuperacao_regras enable row level security;
alter table recuperacao_envios enable row level security;
revoke all on recuperacao_regras, recuperacao_envios from anon, authenticated;
grant select, insert, update on recuperacao_regras to authenticated;
grant select on recuperacao_envios to authenticated;
grant all on recuperacao_regras, recuperacao_envios to service_role;
create policy recuperacao_regras_admin on recuperacao_regras for all to authenticated
  using (is_admin_da_loja(loja_id)) with check (is_admin_da_loja(loja_id));
create policy recuperacao_envios_admin on recuperacao_envios for select to authenticated using (is_admin_da_loja(loja_id));
