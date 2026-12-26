-- NÃO APLICADA. Rodar só quando https://teifood.com.br responder direto (sem redirecionar).
-- Troca só o endereço nas duas tarefas; o segredo continua vindo do Vault.
-- Conferir depois: select status_code, count(*) from net._http_response group by 1;
-- Voltar atrás: o mesmo comando com os dois endereços invertidos.
select cron.alter_job(
  job_id := jobid,
  command := replace(command, 'https://trailer-mackenzie.vercel.app', 'https://teifood.com.br')
)
from cron.job
where jobname in ('ifood-poll', 'mercadopago-renovar');
