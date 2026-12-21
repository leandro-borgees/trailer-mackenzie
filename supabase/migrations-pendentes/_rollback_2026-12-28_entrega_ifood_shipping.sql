begin;
drop function if exists public.entrega_ifood_aplicar(uuid, text, text, jsonb, timestamptz);
drop function if exists public.entrega_ifood_mesclar(uuid, uuid, jsonb);
drop function if exists public.entrega_ifood_iniciar(uuid, uuid, jsonb);
commit;
