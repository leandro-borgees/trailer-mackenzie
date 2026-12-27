-- O banco avisa a rota /api/push/pedido-novo quando um pedido entra na fila da loja.
-- Segredo: o mesmo do polling do iFood (Vault `cron_secret_ifood` = env CRON_SECRET).
-- Aplicar SÓ depois de publicar a rota.
begin;

create or replace function public._avisar_pedido_novo()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_motivo text;
  v_segredo text;
begin
  -- balcão é o próprio lojista lançando
  if new.origem = 'balcao' then return null; end if;

  if tg_op = 'INSERT' then
    if new.status in ('recebido', 'em_preparo') then v_motivo := 'novo'; end if;
  elsif old.estoque_pendente_em is null and new.estoque_pendente_em is not null then
    v_motivo := 'sem_estoque';
  elsif old.status = 'aguardando_pagamento' and old.estoque_pendente_em is null
        and new.status in ('recebido', 'em_preparo') then
    v_motivo := 'novo';
  end if;
  if v_motivo is null then return null; end if;

  -- um aviso que falha nunca pode derrubar o pedido
  begin
    select decrypted_secret into v_segredo from vault.decrypted_secrets where name = 'cron_secret_ifood';
    if v_segredo is null then return null; end if;
    perform net.http_post(
      url := 'https://teifood.com.br/api/push/pedido-novo',
      headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || v_segredo),
      body := jsonb_build_object('pedido_id', new.id, 'motivo', v_motivo),
      timeout_milliseconds := 25000
    );
  exception when others then
    raise warning 'aviso de pedido novo falhou (pedido %): %', new.id, sqlerrm;
  end;
  return null;
end;
$function$;

revoke all on function public._avisar_pedido_novo() from public, anon, authenticated;

drop trigger if exists pedidos_avisar_novo on public.pedidos;
create trigger pedidos_avisar_novo
  after insert or update of status, estoque_pendente_em on public.pedidos
  for each row execute function public._avisar_pedido_novo();

commit;
