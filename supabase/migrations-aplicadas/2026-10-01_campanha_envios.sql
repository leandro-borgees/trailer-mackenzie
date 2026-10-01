-- Marketing: registro de quem já recebeu cada campanha (WhatsApp assistido e push).
-- Aditiva. O admin da loja lê e grava; não há update/delete (histórico).
create table campanha_envios (
  id uuid primary key default gen_random_uuid(),
  loja_id uuid not null references lojas(id),
  campanha_id uuid not null references campanhas(id) on delete cascade,
  cliente_id uuid not null references perfis(id),
  canal text not null check (canal in ('whatsapp','push')),
  enviado_em timestamptz not null default now(),
  unique (campanha_id, cliente_id, canal)
);

create index idx_campanha_envios_campanha on campanha_envios (campanha_id);

alter table campanha_envios enable row level security;

create policy "campanha_envios: admin da loja le" on campanha_envios
  for select using (is_admin_da_loja(loja_id));
create policy "campanha_envios: admin da loja registra" on campanha_envios
  for insert with check (is_admin_da_loja(loja_id));
