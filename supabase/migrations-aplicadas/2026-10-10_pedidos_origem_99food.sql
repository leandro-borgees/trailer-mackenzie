-- PREPARAÇÃO (NÃO APLICADA ainda): aceita 'proprio' | 'ifood' | '99food' | 'keeta' em pedidos.origem.
-- Aplicar só quando a integração 99Food tiver o formato real do pedido (ver docs/plano-integracao-99food.md).
-- Conferir o nome real do check antes (pode ter sido recriado por outra migration):
--   select conname, pg_get_constraintdef(oid) from pg_constraint where conrelid = 'public.pedidos'::regclass and contype = 'c';

alter table public.pedidos drop constraint if exists pedidos_origem_check;
alter table public.pedidos
  add constraint pedidos_origem_check check (origem in ('proprio', 'ifood', '99food', 'keeta'));
