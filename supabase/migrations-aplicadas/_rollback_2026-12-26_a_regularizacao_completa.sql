-- Recusa se já houver regularização de ingrediente. Depois, reaplicar insumos_resolver_cancelamento (2026-12-22) e estoque_regularizar_item (2026-12-25).
do $g$ begin
  if exists (select 1 from public.ingrediente_movimentos where tipo = 'regularizacao') then raise exception 'há regularização de ingrediente gravada'; end if;
end $g$;
drop index public.uq_ingrediente_mov_regularizacao;
drop index public.uq_ingrediente_mov_pedido;
create unique index uq_ingrediente_mov_pedido on public.ingrediente_movimentos (pedido_id, ingrediente_id, tipo) where pedido_id is not null;
alter table public.ingrediente_movimentos drop column pedido_item_id;
