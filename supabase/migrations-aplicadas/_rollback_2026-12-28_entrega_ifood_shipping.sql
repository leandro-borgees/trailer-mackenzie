begin;
drop function if exists public.entrega_ifood_aplicar(uuid, text, text, jsonb, timestamptz);
drop function if exists public.entrega_ifood_mesclar(uuid, uuid, jsonb);
drop function if exists public.entrega_ifood_iniciar(uuid, uuid, jsonb);
delete from public.eventos_saude where tipo = 'ifood_shipping';
alter table public.eventos_saude drop constraint if exists eventos_saude_tipo_check;
alter table public.eventos_saude add constraint eventos_saude_tipo_check
  check (tipo in ('cobranca', 'webhook_pagamento', 'ifood_polling', '99food_webhook'));
commit;
