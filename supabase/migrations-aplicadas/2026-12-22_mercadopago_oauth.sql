-- Conectar Mercado Pago (OAuth) por loja. NÃO aplicada. Rollback: _rollback_mercadopago_oauth.sql
-- Tabelas com RLS ligada e SEM policy: só a service role lê/escreve.

create table public.mercadopago_conexoes (
  loja_id uuid primary key references public.lojas(id),
  mp_user_id text not null,
  conta_nome text,
  access_token text not null,
  refresh_token text not null,
  public_key text not null,
  public_key_anterior text,
  token_manual_md5 text,          -- token colado na hora de conectar: só ele justifica voltar a public key anterior
  expira_em timestamptz not null,
  conectada_em timestamptz not null default now(),
  desconectada_em timestamptz,    -- guardada por 2 dias só pra confirmar pagamento em andamento
  renovacao_id uuid,
  renovando_ate timestamptz,
  atualizado_em timestamptz not null default now()
);
create index mercadopago_conexoes_conta on public.mercadopago_conexoes (mp_user_id);

create table public.mercadopago_oauth_estados (
  nonce uuid primary key,
  loja_id uuid not null references public.lojas(id),
  user_id uuid not null,
  code_verifier text not null,
  expira_em timestamptz not null
);

alter table public.mercadopago_conexoes enable row level security;
alter table public.mercadopago_oauth_estados enable row level security;
revoke all on public.mercadopago_conexoes, public.mercadopago_oauth_estados from public, anon, authenticated;
grant all on public.mercadopago_conexoes, public.mercadopago_oauth_estados to service_role;

create function public.mercadopago_conectar(
  p_loja_id uuid, p_mp_user_id text, p_conta_nome text, p_access text, p_refresh text, p_public_key text, p_expira_em timestamptz
) returns void language plpgsql security definer set search_path = public as $$
declare
  v_atual mercadopago_conexoes%rowtype;
  v_key_antes text;
  v_md5 text;
begin
  select mercadopago_public_key into v_key_antes from loja_config where loja_id = p_loja_id for update;
  if not found then raise exception 'Loja sem configuração'; end if;
  select * into v_atual from mercadopago_conexoes where loja_id = p_loja_id;
  -- reconectando sem desconectar: o "anterior" continua sendo o de antes da primeira conexão
  if v_atual.loja_id is not null and v_atual.desconectada_em is null then
    v_key_antes := v_atual.public_key_anterior;
    v_md5 := v_atual.token_manual_md5;
  else
    select md5(mercadopago_access_token) into v_md5 from configuracoes_pagamento_secretas where loja_id = p_loja_id;
  end if;

  insert into mercadopago_conexoes (loja_id, mp_user_id, conta_nome, access_token, refresh_token, public_key,
    public_key_anterior, token_manual_md5, expira_em)
  values (p_loja_id, p_mp_user_id, p_conta_nome, p_access, p_refresh, p_public_key, v_key_antes, v_md5, p_expira_em)
  on conflict (loja_id) do update set
    mp_user_id = excluded.mp_user_id, conta_nome = excluded.conta_nome, access_token = excluded.access_token,
    refresh_token = excluded.refresh_token, public_key = excluded.public_key,
    public_key_anterior = excluded.public_key_anterior, token_manual_md5 = excluded.token_manual_md5,
    expira_em = excluded.expira_em, conectada_em = now(), desconectada_em = null,
    renovacao_id = null, renovando_ate = null, atualizado_em = now();

  update loja_config set mercadopago_public_key = p_public_key where loja_id = p_loja_id;
  -- ids de cliente são de uma conta do Mercado Pago; são recriados no próximo pagamento com cartão
  delete from perfis_mercadopago_clientes where loja_id = p_loja_id;
end $$;

create function public.mercadopago_desconectar(p_loja_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_atual mercadopago_conexoes%rowtype;
  v_md5 text;
begin
  perform 1 from loja_config where loja_id = p_loja_id for update;
  select * into v_atual from mercadopago_conexoes where loja_id = p_loja_id and desconectada_em is null;
  if not found then return; end if;
  select md5(mercadopago_access_token) into v_md5 from configuracoes_pagamento_secretas where loja_id = p_loja_id;

  update loja_config set mercadopago_public_key =
    case when v_md5 is not null and v_md5 = v_atual.token_manual_md5 then v_atual.public_key_anterior end
  where loja_id = p_loja_id;
  update mercadopago_conexoes set desconectada_em = now(), renovacao_id = null, renovando_ate = null, atualizado_em = now()
  where loja_id = p_loja_id;
  delete from perfis_mercadopago_clientes where loja_id = p_loja_id;
end $$;

-- o refresh token vale uma vez: quem pega a trava (60 s) é o único que renova
create function public.mercadopago_reservar_renovacao(p_loja_id uuid, p_trava uuid)
returns text language sql security definer set search_path = public as $$
  update mercadopago_conexoes set renovacao_id = p_trava, renovando_ate = now() + interval '60 seconds'
  where loja_id = p_loja_id and desconectada_em is null and (renovando_ate is null or renovando_ate < now())
  returning refresh_token;
$$;

create function public.mercadopago_gravar_renovacao(
  p_loja_id uuid, p_trava uuid, p_refresh_antigo text, p_access text, p_refresh text, p_expira_em timestamptz
) returns boolean language plpgsql security definer set search_path = public as $$
begin
  update mercadopago_conexoes set access_token = p_access, refresh_token = p_refresh, expira_em = p_expira_em,
    renovacao_id = null, renovando_ate = null, atualizado_em = now()
  where loja_id = p_loja_id and renovacao_id = p_trava and refresh_token = p_refresh_antigo and desconectada_em is null;
  return found;
end $$;

create function public.mercadopago_limpar()
returns void language sql security definer set search_path = public as $$
  delete from mercadopago_conexoes where desconectada_em < now() - interval '2 days';
  delete from mercadopago_oauth_estados where expira_em < now();
$$;

revoke all on function
  public.mercadopago_conectar(uuid, text, text, text, text, text, timestamptz),
  public.mercadopago_desconectar(uuid),
  public.mercadopago_reservar_renovacao(uuid, uuid),
  public.mercadopago_gravar_renovacao(uuid, uuid, text, text, text, timestamptz),
  public.mercadopago_limpar()
from public, anon, authenticated;
grant execute on function
  public.mercadopago_conectar(uuid, text, text, text, text, text, timestamptz),
  public.mercadopago_desconectar(uuid),
  public.mercadopago_reservar_renovacao(uuid, uuid),
  public.mercadopago_gravar_renovacao(uuid, uuid, text, text, text, timestamptz),
  public.mercadopago_limpar()
to service_role;

-- Renovação diária (mesmo segredo do polling do iFood, já no Vault). Só onde há pg_cron.
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('mercadopago-renovar', '17 7 * * *', $job$
      select net.http_post(
        url := 'https://trailer-mackenzie.vercel.app/api/integracoes/mercadopago/renovar',
        headers := jsonb_build_object(
          'Content-Type', 'application/json',
          'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret_ifood')
        ),
        body := '{}'::jsonb,
        timeout_milliseconds := 25000
      );
    $job$);
  end if;
end $$;
