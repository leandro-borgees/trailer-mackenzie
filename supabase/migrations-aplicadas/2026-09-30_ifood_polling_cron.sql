-- Polling automático do iFood: o pg_cron do Supabase chama, a cada 30 s, a rota
-- /api/integracoes/ifood/poll do app publicado na Vercel. Aplicado em produção.
-- O segredo NÃO fica neste arquivo nem no texto do job: está no Vault com o nome
-- `cron_secret_ifood` e tem que ser IGUAL ao CRON_SECRET da Vercel. Para trocar:
--   1) gere um novo valor e atualize o CRON_SECRET na Vercel (e faça redeploy);
--   2) select vault.update_secret((select id from vault.secrets where name = 'cron_secret_ifood'), '<novo valor>');
-- Para pausar:  select cron.unschedule('ifood-poll');
-- Ver execuções: select * from cron.job_run_details order by start_time desc limit 10;
--                select * from net._http_response order by created desc limit 10;

create extension if not exists pg_net with schema extensions;
create extension if not exists pg_cron;

-- (criado uma vez, com o valor real:)
-- select vault.create_secret('<CRON_SECRET>', 'cron_secret_ifood', 'Segredo do polling do iFood (Authorization Bearer)');

select cron.schedule(
  'ifood-poll',
  '30 seconds',
  $job$
  select net.http_post(
    url := 'https://trailer-mackenzie.vercel.app/api/integracoes/ifood/poll',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret_ifood')
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 25000
  );
  $job$
);
