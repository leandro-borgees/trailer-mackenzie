# Plano — Integração iFood (fases 1 e 2)

Status: **proposta, nada implementado**. Escrito em 2026-09-30.

Objetivo: o lojista que já tem loja no iFood conecta essa loja ao painel de
gestão do Trailler (`/l/[slug]/gestao/integracoes`) e os pedidos do iFood
passam a aparecer na fila de pedidos (com alerta sonoro e comanda), com as
ações de confirmar / pronto / cancelar refletindo no iFood.

> **Aviso sobre as fontes:** as páginas do portal do iFood Developer
> devolveram 403 pro nosso fetch, então os endpoints/campos abaixo vêm de
> resultados de busca + conhecimento prévio da API. Marcados com ⚠️ = conferir
> no portal (com a conta de desenvolvedor logada) antes de codar.

---

## 0. Pré-requisitos (fora do código)

1. Conta no **Portal do Desenvolvedor iFood** (developer.ifood.com.br) — para
   homologar/produzir precisa ser conta **profissional (CNPJ)**; CPF é
   recusado. Para desenvolver, o portal já entrega loja + app de teste.
2. Criar **um app do tipo "distribuído"** (um único client id/secret da
   plataforma Trailler; cada lojista autoriza esse app na loja dele). Módulos a
   habilitar: Merchant, Order, Events (polling). Catalog fica pra fase 3.
3. Env vars novas (Vercel + `.env.local`): `IFOOD_CLIENT_ID`,
   `IFOOD_CLIENT_SECRET`. Nunca `NEXT_PUBLIC_`.
4. Decidir onde roda o polling (ver seção 2.5) — **bloqueia a fase 2**.

---

## 1. Fase 1 — Conexão da loja com o iFood

### 1.1 Fluxo (app distribuído, "código de vínculo") ⚠️

1. Admin clica **Conectar iFood**. Servidor chama
   `POST https://merchant-api.ifood.com.br/authentication/v1.0/oauth/userCode`
   (form-urlencoded, `clientId`) → recebe `userCode`, `authorizationCodeVerifier`,
   `verificationUrl(Complete)`, `expiresIn`.
2. A tela mostra o `userCode` + botão "Abrir Portal do Parceiro"
   (`verificationUrlComplete`). O lojista entra no Portal do Parceiro do iFood,
   confirma o código e autoriza o app.
3. O portal mostra um **código de autorização**; o lojista cola de volta no
   nosso painel.
4. Servidor troca em `POST .../authentication/v1.0/oauth/token` com
   `grantType=authorization_code`, `clientId`, `clientSecret`,
   `authorizationCode`, `authorizationCodeVerifier` → `accessToken`,
   `refreshToken`, `expiresIn` (~6 h).
5. Servidor lista as lojas do token (`GET /merchant/v1.0/merchants` ⚠️). Uma só
   → grava direto. Várias → tela pra escolher qual vincular a esta loja.
6. Status vira `conectada`.

Renovação: `grantType=refresh_token` (`clientId`, `clientSecret`,
`refreshToken`). Renovar quando faltar < 10 min pra expirar (feito pelo
próprio poller, sob demanda). Se o refresh falhar (401/invalid_grant) →
status `erro`, tela mostra "Reconectar".

### 1.2 Migration `2026-10-XX_ifood_integracao.sql`

```sql
-- Estado da integração (visível ao admin da loja; SEM tokens)
create table loja_integracoes (
  id uuid primary key default gen_random_uuid(),
  loja_id uuid not null references lojas(id),
  provedor text not null check (provedor in ('ifood')),
  status text not null default 'desconectada'
    check (status in ('desconectada','aguardando_autorizacao','conectada','erro')),
  merchant_id text,            -- id da loja no iFood
  merchant_nome text,
  auto_confirmar boolean not null default true,   -- ver decisão D3
  ultimo_polling_em timestamptz,
  ultimo_erro text,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  unique (loja_id, provedor)
);
alter table loja_integracoes enable row level security;
create policy "loja_integracoes: admin da loja le" on loja_integracoes
  for select using (is_admin_da_loja(loja_id));
-- sem policy de insert/update/delete: escrita só via service role (rotas de API
-- que antes validam is_admin_da_loja).

-- Segredos (mesmo padrão de configuracoes_pagamento_secretas): RLS ligada e
-- NENHUMA policy → só service role lê/escreve.
create table loja_integracoes_secretas (
  loja_id uuid not null references lojas(id),
  provedor text not null,
  user_code text,
  authorization_code_verifier text,
  user_code_expira_em timestamptz,
  access_token text,
  refresh_token text,
  token_expira_em timestamptz,
  primary key (loja_id, provedor)
);
alter table loja_integracoes_secretas enable row level security;
```

Obs.: tokens em texto no banco, igual às credenciais de gateway de hoje. Se
quisermos mais proteção, Supabase Vault (`vault.secrets`) — decisão D5.

Atualizar `schema-ifood-condominio.sql` junto (regra do projeto).

### 1.3 Código

| Arquivo (novo) | O que faz |
|---|---|
| `src/lib/ifood/config.ts` | base URL (`https://merchant-api.ifood.com.br`), lê `IFOOD_CLIENT_ID/SECRET`. |
| `src/lib/ifood/auth.ts` (server) | `gerarUserCode()`, `trocarAuthorizationCode()`, `renovarToken()`, `getAccessToken(lojaId)` (renova se preciso; usa service role). |
| `src/lib/ifood/client.ts` (server) | `ifoodFetch(lojaId, path, init)`: injeta Bearer, 1 retry após refresh em 401, timeout, erro tipado. |
| `src/lib/data/integracoes.ts` (server, sem "use client") | `getIntegracoesDaLoja(lojaId)` → linhas de `loja_integracoes`. |
| `src/lib/data/integracoes-actions.ts` ("use client") | chamadas `fetch` às rotas abaixo. |
| `src/app/api/integracoes/ifood/iniciar/route.ts` | POST `{lojaId}`: valida `is_admin_da_loja`, gera userCode, grava secretas + status `aguardando_autorizacao`, devolve `userCode`/URL. |
| `src/app/api/integracoes/ifood/autorizar/route.ts` | POST `{lojaId, authorizationCode}`: troca por token, lista merchants, grava, status `conectada` (ou devolve lista pra escolher). |
| `src/app/api/integracoes/ifood/vincular/route.ts` | POST `{lojaId, merchantId}`: quando havia mais de uma loja. |
| `src/app/api/integracoes/ifood/desconectar/route.ts` | POST `{lojaId}`: apaga tokens, status `desconectada`. |

Regras (do CLAUDE.md): rota nunca confia em `loja_id` do client sem checar
`is_admin_da_loja` no servidor; escrita com service role só depois disso.

### 1.4 UI (`IntegracoesView.tsx`)

- `page.tsx` passa `lojaId` + `integracoes` (dado real) pra view.
- Card do iFood vira funcional: estados **Desconectado** (botão Conectar) →
  **Aguardando autorização** (mostra `userCode`, link do portal, campo do código
  de autorização, contagem de expiração) → **Conectado** (nome da loja iFood,
  "último polling há X", toggle pausar, botão desconectar) → **Erro**
  (mensagem + Reconectar).
- Bigdim/Consumer/Rappi continuam como "solicitar interesse" (hoje só toast).
- Remover o estado local fake de "Minhas integrações" (`minhasIniciais`).

### 1.5 Critério de pronto da fase 1
Conectar/desconectar com a **loja de teste do iFood** funciona, tokens somem da
resposta ao browser, RLS impede outro admin de ver a integração, token renova.

---

## 2. Fase 2 — Pedidos do iFood entrando no painel

### 2.1 Mapa de eventos ⚠️

Polling: `GET /order/v1.0/events:polling` a cada **30 s** (requisito de
homologação), com header `x-polling-merchants: <merchantId>` quando aplicável.
Depois `POST /order/v1.0/events/acknowledgment` com
`[{ "id": "<eventId>" }, ...]` (⚠️ a busca devolveu `orders:acknowledgment` /
`acknowledgedEventIds` — confirmar formato exato). Evento não confirmado
volta no próximo polling ⇒ **todo o processamento tem que ser idempotente**.

| Código iFood | Significado | Ação no Trailler |
|---|---|---|
| `PLC` (PLACED) | pedido novo | `GET /order/v1.0/orders/{id}` → criar pedido local; se `auto_confirmar`, `POST /orders/{id}/confirm` |
| `CFM` (CONFIRMED) | confirmado | garantir status `em_preparo` |
| `RTP` (READY_TO_PICKUP) | pronto | status local `finalizado` |
| `DSP` (DISPATCHED) | saiu p/ entrega | (só registra; local segue `em_preparo` ou `finalizado` — D4) |
| `CON` (CONCLUDED) | concluído | `finalizado` |
| `CAN` (CANCELLED) | cancelado (cliente/iFood/loja) | `cancelado` |
| `HSD`/`HSS`... (handshake/disputa) | negociação de cancelamento | **fora da fase 2**; só logar evento (fase 4). Ack normalmente pra não ficar repetindo. |

Confirmar no portal a lista completa de códigos e o momento exato em que o
pedido "expira" sem confirmação (busca indicou ~8 min ⚠️).

### 2.2 Migration `2026-10-XX_pedidos_origem_ifood.sql`

Mudanças em tabelas existentes — **cuidado, produção tem dado real**;
todas aditivas/relaxantes, sem reescrever linhas.

```sql
-- pedidos
alter table pedidos alter column cliente_id drop not null;
alter table pedidos
  add column origem text not null default 'proprio' check (origem in ('proprio','ifood')),
  add column origem_pedido_id text,          -- id do pedido no iFood
  add column origem_codigo text,             -- displayId curto ("#4821") p/ a comanda
  add column cliente_nome_externo text,
  add column cliente_celular_externo text,
  add column origem_dados jsonb;             -- pagamento, tipo (DELIVERY/TAKEOUT), endereço, taxa, obs, benefícios
alter table pedidos add constraint pedidos_cliente_conforme_origem
  check (origem <> 'proprio' or cliente_id is not null);
create unique index uq_pedidos_origem
  on pedidos (loja_id, origem, origem_pedido_id) where origem_pedido_id is not null;

-- itens: item do iFood pode não casar com produto nosso
alter table pedido_itens alter column produto_id drop not null;
alter table pedido_itens add column opcoes jsonb;   -- complementos [{nome, qtd, preco}]

-- log de eventos (idempotência + depuração; nada de segredo aqui)
create table ifood_eventos (
  id text primary key,                        -- id do evento no iFood
  loja_id uuid not null references lojas(id),
  pedido_origem_id text,
  codigo text not null,
  payload jsonb,
  processado_em timestamptz,
  erro text,
  recebido_em timestamptz not null default now()
);
alter table ifood_eventos enable row level security;
create policy "ifood_eventos: admin da loja le" on ifood_eventos
  for select using (is_admin_da_loja(loja_id));
```

Ajustes obrigatórios em objetos que assumem `cliente_id` não nulo:

1. **Trigger `sincroniza_cliente_e_transacao_pedido`** (quebraria: `transacoes.cliente_id`
   e `clientes_loja.cliente_id` são `not null`). Fazer `if new.origem <> 'proprio' then return new; end if;`
   no começo → pedido iFood **não** vira "transação de gateway" nem "cliente
   da loja". (Faturamento iFood nas Finanças = decisão D6.)
2. **View `vw_pedidos_admin`**: recriar incluindo `origem`, `origem_codigo`,
   `cliente_nome_externo`, `cliente_celular_externo`, `origem_dados`
   (colunas novas no fim; manter `security_invoker = true`).
3. **RLS de `pedidos`** usa `auth.uid() = cliente_id`: com `cliente_id` nulo a
   condição vira falso/nulo → só admin enxerga. Correto.
4. **RPCs de escrita só para o poller** (service role; `revoke ... from public, anon, authenticated`):
   - `ifood_registrar_pedido(p_loja_id, p_origem_pedido_id, p_codigo, p_valor_total, p_nome, p_celular, p_dados jsonb, p_itens jsonb)` →
     insere pedido `em_preparo` (+ `pronto_estimado_em` pelo mesmo cálculo de `tempo_preparo_minutos`) e itens em uma transação; `on conflict (loja_id, origem, origem_pedido_id) do nothing` → retorna id (ou o existente). `pagamento_gateway='ifood'`, `pagamento_metodo=null`.
   - `ifood_atualizar_status(p_loja_id, p_origem_pedido_id, p_status)` → só transições válidas, nunca "volta" um `cancelado`/`finalizado`.
5. `atualizar_status_pedido` (admin) segue igual; o vínculo com a API iFood fica na camada de app (2.4).
6. Checar o `check` de `status` do schema (`retirado` aparece na RPC mas não no
   check do snapshot) — ver `migration-status-retirado.sql` antes de mexer.

O **alerta sonoro/aviso "Novo pedido"** (`AdminRealtimeAlerta`) e a lista
(`AdminPedidosSupabase`) escutam `postgres_changes` em `pedidos` por `loja_id` →
o insert via service role dispara os dois **sem mudança**. Só precisa
tratar `cliente_id` nulo no mapeamento.

### 2.3 Código do ingest

| Arquivo (novo/alterado) | O que faz |
|---|---|
| `src/lib/ifood/eventos.ts` | `pollLoja(lojaId)`: token → polling → para cada evento: grava em `ifood_eventos` (ignora se já processado) → despacha por código → ack **só dos que processou com sucesso ou são ignoráveis**. |
| `src/lib/ifood/pedido-mapper.ts` | Converte o JSON do iFood → args de `ifood_registrar_pedido`. **Função pura + testes vitest** (o repo já tem vitest) com fixtures de pedido real da loja de teste: total, itens, complementos → `opcoes`, cliente, tipo entrega/retirada, pagamento, observações. |
| `src/lib/ifood/status-map.ts` | Código de evento → status local (tabela 2.1). Puro + testes. |
| `src/lib/ifood/acoes.ts` | `confirmar`, `iniciarPreparo`, `pronto`, `solicitarCancelamento(motivo)` → chamam `ifoodFetch`. |
| `src/app/api/integracoes/ifood/poll/route.ts` | `POST`/`GET` protegido por `Authorization: Bearer $CRON_SECRET` (env nova). Percorre `loja_integracoes` `status='conectada'` e chama `pollLoja` em paralelo limitado; atualiza `ultimo_polling_em`/`ultimo_erro`. |
| `src/lib/data/pedidos.ts` | `getPedidosAdmin`: tolerar `cliente_id` nulo (só buscar `perfis` dos ids não nulos; nome = `cliente_nome_externo`). Tipos em `src/lib/types.ts`: `origem`, `origem_codigo`, etc. |
| `src/lib/data/pedidos-actions.ts` | Ao mudar status de pedido com `origem='ifood'`: **1º chamar iFood, 2º gravar local** (falha do iFood → erro na tela, local intacto). Mapeia: em_preparo→`startPreparation`, finalizado→`readyToPickup`, cancelado→`requestCancellation`. |
| `src/app/l/[lojaSlug]/gestao/pedidos/AdminPedidosView.tsx` | Badge "iFood" + `#origem_codigo`; mostrar tipo (retirada/entrega), endereço, pagamento "pago no iFood/na entrega/dinheiro" (troco!), observações e complementos dos itens; esconder "Confirmar pagamento" etc. que não se aplicam. |
| `src/lib/impressao/*` | Comanda: cabeçalho "iFood #4821", nome/telefone do `*_externo`, complementos por item, forma de pagamento/troco, endereço quando entrega. |

Idempotência em 3 camadas: `ifood_eventos.id` (PK), índice único
`uq_pedidos_origem`, e `do nothing` na RPC. Falha no meio (ex.: `GET orders/{id}`
deu 5xx) → **não dar ack** → evento volta em 30 s.

### 2.4 Confirmação (8 min) — ponto de atenção ⚠️

Se `auto_confirmar = true` (default): o poller confirma no iFood assim que grava o
pedido, e o pedido já entra `em_preparo` (bate com a regra "não há etapa de
aceite" do resto do sistema). Se `false`: precisa de um status intermediário
(`aguardando_aceite`) + botões Aceitar/Recusar + cronômetro — **fora da fase 2**
(D3). Falha ao confirmar → log em `ifood_eventos.erro` + alerta visível na
tela de Integrações, porque pedido não confirmado é cancelado pelo iFood.

### 2.5 Onde roda o polling (decisão bloqueante D1)

Vercel Hobby só aceita Cron **diário**; 30 s é impossível. Opções:

| Opção | Prós | Contras |
|---|---|---|
| **A. Supabase `pg_cron` + `pg_net`** chamando `/api/integracoes/ifood/poll` a cada 30 s | tudo no stack atual, sem custo extra; `pg_cron` aceita intervalo em segundos | precisa da extensão ligada; depende da URL pública + `CRON_SECRET` |
| **B. Edge Function Supabase** agendada | mais perto do banco | segundo runtime/deploy pra manter (código TS duplicado) |
| **C. Worker externo** (Railway/Fly/VPS) | controle total, sem limite | infra + custo novos |
| **D. Vercel Pro cron (1 min)** | simples | 1 min ≠ 30 s (risco na homologação) e custo |

Recomendação: **A** (pg_cron a cada 30 s → rota `poll`). O `poll` em si é
curto (lista lojas conectadas, 1 request por loja); com muitas lojas, paginar
por lote ou fan-out.

### 2.6 Testes e validação
- Vitest: `pedido-mapper`, `status-map`, e a lógica de ack (só confirma o que processou).
- Ponta a ponta na **loja de teste do iFood** (o portal tem simulador de pedido): PLC→aparece na fila com som; RTP/CAN refletem; reenvio do mesmo evento não duplica.
- **Nunca** apontar o app de teste pra loja de produção do Erivan nem criar pedido/cobrança de teste em produção (regra do CLAUDE.md). Testes em outro `loja_id`/projeto de teste, ou branch do Supabase.
- Checklist de homologação iFood (chamado no portal) — rodar quando a fase 2 estiver estável.

### 2.7 Critério de pronto da fase 2
Pedido criado no simulador do iFood aparece em ≤ 30 s na fila da loja
conectada, com alerta sonoro, comanda impressa correta, sem duplicar; mudar
status no painel reflete no iFood; cancelamento pelo cliente no iFood reflete
aqui; erros de token/confirmação ficam visíveis na tela de Integrações.

---

## 3. Ordem de execução sugerida

1. Pré-requisitos (seção 0) + decisão D1.
2. Migration 1.2 (branch do Supabase) → `lib/ifood/{config,auth,client}` → rotas → UI de conexão. **Entrega: fase 1.**
3. Migration 2.2 (incl. trigger/view/RPCs) → mapper/status-map com testes → `pollLoja` + rota `poll` → agendamento (D1).
4. UI de pedidos/comanda para origem iFood → ações bidirecionais.
5. Teste E2E no sandbox, revisão de RLS, atualizar `schema-ifood-condominio.sql` e CLAUDE.md.

## 4. Decisões abertas

- **D1** Onde roda o polling (2.5) — recomendo pg_cron.
- **D2** Conta CNPJ pra homologar/produzir — sem ela só dá pra rodar em sandbox.
- **D3** Auto-confirmar pedido do iFood (simples, recomendado agora) vs. fluxo de aceite manual (exige novo status).
- **D4** Pedido iFood de **entrega**: hoje o Trailler é só retirada. Na fase 2 mostrar endereço/tipo e tratar `DSP`/entregador só como informação? Ou filtrar? Recomendo mostrar e não bloquear.
- **D5** Tokens em texto (padrão atual) vs. Supabase Vault.
- **D6** Faturamento iFood entra em Finanças/Dashboard? Sugestão: entra, separado por `origem`, e fora de `transacoes` (que é "gateway"). Confere `src/lib/data/dashboard.ts` (queries em `pedidos`, ~linha 128) — hoje somaria iFood junto sem distinguir.
- **D7** Uma loja Trailler ↔ um merchant iFood (proposto) ou vários por loja.

## 5. Fora do escopo (fases 3–4)
Importar/sincronizar cardápio (Catalog v2, complementos), pausar item, abrir/fechar
loja, handshake de cancelamento/disputa, pedidos agendados, webhook (não
existe pra app distribuído).
