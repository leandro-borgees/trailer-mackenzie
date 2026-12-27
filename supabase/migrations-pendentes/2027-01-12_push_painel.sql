-- Aparelhos do painel (lojista) que recebem o aviso de pedido novo. Separada de push_subscriptions:
-- o mesmo aparelho tem um endpoint só, e o lojista passaria a receber as promoções do cliente.
begin;

create table public.push_inscricoes_painel (
  id uuid primary key default gen_random_uuid(),
  loja_id uuid not null references public.lojas(id) on delete cascade,
  user_id uuid not null references public.perfis(id) on delete cascade,
  endpoint text not null,
  p256dh text not null,
  auth text not null,
  criado_em timestamptz not null default now(),
  unique (user_id, loja_id, endpoint)
);
create index idx_push_inscricoes_painel_loja on public.push_inscricoes_painel (loja_id);

alter table public.push_inscricoes_painel enable row level security;
revoke all on public.push_inscricoes_painel from anon, authenticated;
grant select, insert, update, delete on public.push_inscricoes_painel to authenticated;
grant all on public.push_inscricoes_painel to service_role;

create policy "painel: ve as proprias" on public.push_inscricoes_painel
  for select using (user_id = auth.uid());
create policy "painel: admin inscreve o proprio aparelho" on public.push_inscricoes_painel
  for insert with check (user_id = auth.uid() and is_admin_da_loja(loja_id));
create policy "painel: admin atualiza o proprio aparelho" on public.push_inscricoes_painel
  for update using (user_id = auth.uid()) with check (user_id = auth.uid() and is_admin_da_loja(loja_id));
-- apagar não exige continuar admin: quem saiu da loja ainda limpa o próprio aparelho
create policy "painel: apaga as proprias" on public.push_inscricoes_painel
  for delete using (user_id = auth.uid());

alter table public.eventos_saude drop constraint if exists eventos_saude_tipo_check;
alter table public.eventos_saude add constraint eventos_saude_tipo_check
  check (tipo in ('cobranca', 'webhook_pagamento', 'ifood_polling', '99food_webhook', 'ifood_shipping', 'push_pedido'));

commit;
