-- Correção de segurança: a migration 2026-12-24_multiplas_contas_a recriou vw_pedidos_admin
-- sem "security_invoker", e a view passou a ignorar a RLS de pedidos.
alter view public.vw_pedidos_admin set (security_invoker = true);
revoke insert, update, delete, truncate, references, trigger on public.vw_pedidos_admin from public, anon, authenticated;
revoke select on public.vw_pedidos_admin from public, anon;
grant select on public.vw_pedidos_admin to authenticated;
