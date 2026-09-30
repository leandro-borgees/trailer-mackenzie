-- Fase 4C: cancelamento negociado (handshake) do iFood. Quando o cliente pede
-- pra cancelar, o iFood abre uma "disputa" que a loja precisa aceitar ou recusar
-- até `expira_em`; se ninguém responde vale `acao_timeout` (em geral aceita).
-- Só tabela/funções novas: nada existente muda.

create table ifood_disputas (
  id text primary key,                          -- disputeId do iFood
  loja_id uuid not null references lojas(id),
  pedido_id uuid references pedidos(id) on delete set null,
  pedido_origem_id text not null,               -- id do pedido no iFood
  acao text,                                    -- ex.: CANCELLATION
  tipo text,                                    -- handshakeType
  mensagem text,                                -- motivo dito pelo cliente
  expira_em timestamptz,
  acao_timeout text,                            -- o que o iFood faz se ninguém responder
  alternativas jsonb,
  status text not null default 'pendente'
    check (status in ('pendente', 'aceita', 'recusada', 'expirada', 'encerrada')),
  motivo_recusa text,
  respondido_em timestamptz,
  criado_em timestamptz not null default now()
);

create index idx_ifood_disputas_loja_status on ifood_disputas (loja_id, status);
create index idx_ifood_disputas_pedido on ifood_disputas (pedido_id);

alter table ifood_disputas enable row level security;

-- leitura só pro admin da loja; escrita só via service role (funções abaixo e
-- rota de API depois de conferir is_admin_da_loja).
create policy "ifood_disputas: admin da loja le" on ifood_disputas
  for select using (is_admin_da_loja(loja_id));

-- alerta em tempo real no painel (mesmo padrão de `pedidos`)
alter publication supabase_realtime add table ifood_disputas;

-- Registra uma disputa pendente (idempotente: o iFood repete evento não confirmado).
create or replace function ifood_registrar_disputa(
  p_loja_id uuid,
  p_disputa_id text,
  p_pedido_origem_id text,
  p_acao text,
  p_tipo text,
  p_mensagem text,
  p_expira_em timestamptz,
  p_acao_timeout text,
  p_alternativas jsonb
)
returns text
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_pedido_id uuid;
begin
  select id into v_pedido_id from pedidos
    where loja_id = p_loja_id and origem = 'ifood' and origem_pedido_id = p_pedido_origem_id;

  insert into ifood_disputas (id, loja_id, pedido_id, pedido_origem_id, acao, tipo, mensagem, expira_em, acao_timeout, alternativas)
  values (p_disputa_id, p_loja_id, v_pedido_id, p_pedido_origem_id, p_acao, p_tipo, p_mensagem, p_expira_em, p_acao_timeout, p_alternativas)
  on conflict (id) do nothing;

  return p_disputa_id;
end;
$$;

-- Fecha uma disputa (resposta nossa ou evento de fechamento do iFood). Só sai de
-- "pendente": nunca reabre nem sobrescreve uma disputa já resolvida.
create or replace function ifood_fechar_disputa(p_loja_id uuid, p_disputa_id text, p_status text, p_motivo_recusa text default null)
returns boolean
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_linhas int;
begin
  if p_status not in ('aceita', 'recusada', 'expirada', 'encerrada') then
    raise exception 'Status inválido: %', p_status;
  end if;

  update ifood_disputas
    set status = p_status,
        motivo_recusa = coalesce(p_motivo_recusa, motivo_recusa),
        respondido_em = now()
    where id = p_disputa_id and loja_id = p_loja_id and status = 'pendente';
  get diagnostics v_linhas = row_count;
  return v_linhas > 0;
end;
$$;

revoke execute on function ifood_registrar_disputa(uuid, text, text, text, text, text, timestamptz, text, jsonb) from public, anon, authenticated;
revoke execute on function ifood_fechar_disputa(uuid, text, text, text) from public, anon, authenticated;
grant execute on function ifood_registrar_disputa(uuid, text, text, text, text, text, timestamptz, text, jsonb) to service_role;
grant execute on function ifood_fechar_disputa(uuid, text, text, text) to service_role;
