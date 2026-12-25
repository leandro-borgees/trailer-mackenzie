-- Motivo do cancelamento de pedido do site e do balcão. Tabela à parte: o cliente lê `pedidos`.
-- Não mexe nas funções de status; o painel grava depois de cancelar (e funciona sem esta migration).
create table pedido_cancelamentos (
  pedido_id uuid primary key references pedidos(id) on delete cascade,
  loja_id uuid not null references lojas(id) on delete cascade,
  motivo text not null,
  criado_em timestamptz not null default now(),
  criado_por uuid
);
create index idx_pedido_cancelamentos_loja on pedido_cancelamentos (loja_id);
alter table pedido_cancelamentos enable row level security;
create policy pedido_cancelamentos_le on pedido_cancelamentos for select to authenticated using (is_admin_da_loja(loja_id));
revoke all on pedido_cancelamentos from anon, authenticated;
grant select on pedido_cancelamentos to authenticated;
grant all on pedido_cancelamentos to service_role;

create function pedido_motivo_cancelamento(p_pedido_id uuid, p_motivo text) returns void language plpgsql security definer set search_path = public as $$
declare v record; m text := left(trim(coalesce(p_motivo, '')), 300);
begin
  select loja_id, status into v from pedidos where id = p_pedido_id;
  if not found or not coalesce(is_admin_da_loja(v.loja_id), false) then raise exception 'Pedido não encontrado.'; end if;
  if v.status <> 'cancelado' then raise exception 'O pedido não está cancelado.'; end if;
  if m = '' then raise exception 'Informe o motivo.'; end if;
  insert into pedido_cancelamentos (pedido_id, loja_id, motivo, criado_por) values (p_pedido_id, v.loja_id, m, auth.uid())
  on conflict (pedido_id) do nothing;
end $$;
revoke all on function pedido_motivo_cancelamento(uuid, text) from public, anon, authenticated;
grant execute on function pedido_motivo_cancelamento(uuid, text) to authenticated;

notify pgrst, 'reload schema';
