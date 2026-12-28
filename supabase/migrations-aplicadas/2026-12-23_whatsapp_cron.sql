-- APLICADA em 27/12/2026; a rota respondeu 200.
-- O segredo do Vault 'cron_secret_ifood' é o mesmo CRON_SECRET da Vercel.
select cron.schedule('whatsapp-fila', '30 seconds', $$
  select net.http_post(
    url := 'https://teifood.com.br/api/whatsapp/cron',
    headers := jsonb_build_object('Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret_ifood')),
    timeout_milliseconds := 55000
  );
$$);
