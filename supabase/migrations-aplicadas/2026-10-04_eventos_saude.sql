-- Saúde do sistema: registro de falhas (cobrança, webhook de pagamento, polling do iFood).
-- Aditiva. Escrita só pela service_role (nenhuma policy de insert/update/delete);
-- leitura: super-admin vê tudo, admin da loja vê as da própria loja.
create table eventos_saude (
  id uuid primary key default gen_random_uuid(),
  loja_id uuid references lojas(id) on delete cascade,
  tipo text not null check (tipo in ('cobranca','webhook_pagamento','ifood_polling')),
  mensagem text not null,
  detalhe jsonb,
  criado_em timestamptz not null default now()
);

create index idx_eventos_saude_criado on eventos_saude (criado_em desc);
create index idx_eventos_saude_loja_tipo on eventos_saude (loja_id, tipo, criado_em desc);

alter table eventos_saude enable row level security;

create policy "eventos_saude: super admin ou admin da loja le" on eventos_saude
  for select using (is_super_admin() or (loja_id is not null and is_admin_da_loja(loja_id)));
