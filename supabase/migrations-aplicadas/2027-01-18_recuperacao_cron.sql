-- De hora em hora chama a rota de recuperação (mesmo segredo do polling do iFood).
-- Aplicar SÓ depois de publicar a rota. Pausar: select cron.unschedule('recuperacao-clientes');
select cron.schedule('recuperacao-clientes', '17 * * * *', $$
  select net.http_post(
    url := 'https://teifood.com.br/api/recuperacao/rodar',
    headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret_ifood')),
    body := '{}'::jsonb,
    timeout_milliseconds := 55000
  )
$$);
