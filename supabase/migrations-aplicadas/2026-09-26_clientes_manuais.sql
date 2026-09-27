-- CLIENTES_MANUAIS: cliente cadastrado pelo lojista no painel (Gestão >
-- Clientes), sem conta de login. Clientes que fazem pedido continuam vindo de
-- clientes_loja (mantida por trigger); esta tabela guarda só os cadastros
-- feitos à mão (balcão, telefone, indicação).
create table clientes_manuais (
  id uuid primary key default gen_random_uuid(),
  loja_id uuid not null references lojas(id),
  nome text not null check (length(trim(nome)) > 0),
  celular text,
  email text,
  observacoes text,
  criado_em timestamptz not null default now()
);

create index idx_clientes_manuais_loja_id on clientes_manuais (loja_id);

alter table clientes_manuais enable row level security;

create policy "clientes_manuais: admin da loja gerencia" on clientes_manuais
  for all using (is_admin_da_loja(loja_id)) with check (is_admin_da_loja(loja_id));
