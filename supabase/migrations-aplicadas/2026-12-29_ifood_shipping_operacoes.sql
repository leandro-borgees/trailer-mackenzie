-- Shipping do iFood: registro de cada operação crítica (cotar, registrar, cancelar, endereço...) para os critérios de
-- homologação (log com orderId/horário/status por 30 dias, taxa de sucesso e latência). Aditiva. Escrita só pela service_role;
-- leitura: super-admin vê tudo, admin da loja vê as da própria loja. Não há rotina de limpeza: nada é apagado antes de 30 dias.
create table public.ifood_shipping_operacoes (
  id uuid primary key default gen_random_uuid(),
  criado_em timestamptz not null default now(),
  loja_id uuid references public.lojas(id) on delete cascade,
  pedido_id uuid,
  ship_id text,
  operacao text not null,
  ok boolean not null,
  status_http integer,
  duracao_ms integer not null,
  erro text
);
create index idx_ifood_shipping_op_criado on public.ifood_shipping_operacoes (criado_em desc);
create index idx_ifood_shipping_op_loja on public.ifood_shipping_operacoes (loja_id, criado_em desc);

alter table public.ifood_shipping_operacoes enable row level security;
create policy "ifood_shipping_operacoes: super admin ou admin da loja le" on public.ifood_shipping_operacoes
  for select using (is_super_admin() or (loja_id is not null and is_admin_da_loja(loja_id)));
revoke all on public.ifood_shipping_operacoes from anon;
revoke insert, update, delete, truncate, references, trigger on public.ifood_shipping_operacoes from authenticated;
