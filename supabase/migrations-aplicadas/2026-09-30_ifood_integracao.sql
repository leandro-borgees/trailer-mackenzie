-- INTEGRAÇÃO iFOOD (fase 1: conexão da loja). Só tabelas novas — nada
-- existente é alterado.

-- Estado da integração, visível ao admin da loja. SEM tokens.
create table loja_integracoes (
  id uuid primary key default gen_random_uuid(),
  loja_id uuid not null references lojas(id),
  provedor text not null check (provedor in ('ifood')),
  status text not null default 'desconectada'
    check (status in ('desconectada','aguardando_autorizacao','conectada','erro')),
  merchant_id text,
  merchant_nome text,
  auto_confirmar boolean not null default true,
  ultimo_polling_em timestamptz,
  ultimo_erro text,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  unique (loja_id, provedor)
);

alter table loja_integracoes enable row level security;

-- Só leitura pro admin da loja. Escrita: apenas service role (rotas de API
-- em /api/integracoes/*, que antes validam is_admin_da_loja).
create policy "loja_integracoes: admin da loja le" on loja_integracoes
  for select using (is_admin_da_loja(loja_id));

-- Segredos (mesmo padrão de configuracoes_pagamento_secretas): RLS ligada e
-- NENHUMA policy -> só a service role lê/escreve.
create table loja_integracoes_secretas (
  loja_id uuid not null references lojas(id),
  provedor text not null check (provedor in ('ifood')),
  user_code text,
  authorization_code_verifier text,
  user_code_expira_em timestamptz,
  access_token text,
  refresh_token text,
  token_expira_em timestamptz,
  -- lojas devolvidas na autorização quando o token enxerga mais de uma
  -- (id + nome, sem segredo) — o admin escolhe qual vincular.
  merchants_pendentes jsonb,
  primary key (loja_id, provedor)
);

alter table loja_integracoes_secretas enable row level security;
