begin;
drop table if exists public.push_inscricoes_painel;
delete from public.eventos_saude where tipo = 'push_pedido';
alter table public.eventos_saude drop constraint if exists eventos_saude_tipo_check;
alter table public.eventos_saude add constraint eventos_saude_tipo_check
  check (tipo in ('cobranca', 'webhook_pagamento', 'ifood_polling', '99food_webhook', 'ifood_shipping'));
commit;
