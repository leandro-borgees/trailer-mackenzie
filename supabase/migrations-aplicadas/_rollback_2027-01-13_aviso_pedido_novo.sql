begin;
drop trigger if exists pedidos_avisar_novo on public.pedidos;
drop function if exists public._avisar_pedido_novo();
commit;
