-- APLICADA em 2026-12-18. Guarda POR QUE um item foi pausado numa conta (manual x falta de estoque), pra reposição só desfazer as de estoque.
-- Rollback: drop table public.marketplace_pausas;
set local lock_timeout = '5s';
create table public.marketplace_pausas (
  loja_id uuid not null references public.lojas(id) on delete cascade,
  produto_id uuid not null references public.produtos(id) on delete cascade,
  integracao_id uuid not null references public.loja_integracoes(id) on delete cascade,
  motivo text not null check (motivo in ('manual', 'estoque')),
  usuario_id uuid,
  criado_em timestamptz not null default now(),
  primary key (produto_id, integracao_id)
);
create index idx_marketplace_pausas_loja on public.marketplace_pausas (loja_id);
alter table public.marketplace_pausas enable row level security;
create policy "marketplace_pausas: admin da loja le" on public.marketplace_pausas for select using (public.is_admin_da_loja(loja_id));
revoke all on public.marketplace_pausas from public, anon, authenticated;
grant select on public.marketplace_pausas to authenticated;
grant all on public.marketplace_pausas to service_role;
