-- NÃO APLICADA e não testada (precisa de pg_cron/pg_net). Rodar só depois do deploy com as envs.
-- O segredo do Vault 'cron_secret_ifood' é o mesmo CRON_SECRET da Vercel.
select cron.schedule('whatsapp-fila', '30 seconds', $$
  select net.http_post(
    url := 'https://trailer-mackenzie.vercel.app/api/whatsapp/cron',
    headers := jsonb_build_object('Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret_ifood')),
    timeout_milliseconds := 55000
  );
$$);
