-- Desfaz mercadopago_oauth.sql. Antes, desconecta quem estiver conectado, pra não sobrar public key de uma conta
-- com o token colado de outra.
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'mercadopago-renovar';
  end if;
end $$;

select public.mercadopago_desconectar(loja_id) from public.mercadopago_conexoes where desconectada_em is null;

drop function public.mercadopago_conectar(uuid, text, text, text, text, text, timestamptz);
drop function public.mercadopago_desconectar(uuid);
drop function public.mercadopago_reservar_renovacao(uuid, uuid);
drop function public.mercadopago_gravar_renovacao(uuid, uuid, text, text, text, timestamptz);
drop function public.mercadopago_limpar();
drop table public.mercadopago_conexoes;
drop table public.mercadopago_oauth_estados;
