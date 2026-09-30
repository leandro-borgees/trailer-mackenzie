# Plano — Fase 4 do iFood

Status: **proposta**. 2026-09-30. Escopo escolhido pelo dono: cancelamento negociado
(handshake), loja aberta/fechada + item pausado no iFood, pizza, e faturamento do iFood
separado por origem. **Fora do escopo:** sincronizar PREÇO Trailler → iFood.

Regra comum: tudo que escreve no iFood é por loja, só com a integração `conectada`, só pelo
servidor, e quando falha o painel avisa e o dado local não muda (mesmo padrão de `pedido-status`).
Toda migration em produção precisa de aprovação explícita do dono.

Ordem recomendada: **4A → 4C → 4B → 4D** (do mais seguro ao mais exploratório).

---

## 4A — Faturamento do iFood separado (só leitura, sem risco)

- Dashboard continua somando tudo e ganha o recorte "via iFood" (receita e nº de pedidos no
  período, e quanto é próprio). `src/lib/data/dashboard.ts` (queries em `pedidos`) passa a
  trazer `origem`; cards/gráfico mostram a divisão sem esconder número nenhum.
- Finanças segue só com `transacoes` (gateway próprio) — o iFood é pago fora do Trailler.
  A tela ganha uma nota curta explicando isso, pra ninguém achar que o total está errado.
- Pedido cancelado do iFood não entra na receita (mesma regra dos próprios).
- Sem migration.

## 4C — Cancelamento negociado (handshake)

Dados reais que já recebemos (pedido de teste cancelado pelo portal):
`CAR` (CANCELLATION_REQUESTED, `metadata: {ORIGIN, reason_code, details}`) seguido de `CAN`
(`metadata: {CANCEL_ORIGIN, CANCEL_CODE, CANCEL_REASON, CANCELLATION_DISPUTE{IS_CONTESTABLE...}}`).
Pela documentação (⚠️ conferir no portal): evento `HSD` (HANDSHAKE_DISPUTE) abre uma
negociação, com `metadata: {disputeId, action, handshakeType, handshakeGroup, message,
expiresAt, timeoutAction}`; a loja responde com `accept`, `reject` (com motivo) ou
`alternative` (reembolso/mais tempo); `HSS` (settlement) fecha com ACCEPTED/REJECTED.
Se ninguém responde até `expiresAt`, vale o `timeoutAction` (em geral aceita): **o painel
precisa alertar alto e mostrar a contagem regressiva**.

- Tabela nova `ifood_disputas` (PK = disputeId): `loja_id`, `pedido_id`, `acao`, `tipo`, `mensagem`,
  `expira_em`, `acao_timeout`, `status` (pendente/aceita/recusada/expirada/com_alternativa),
  `respondido_em`. RLS: admin da loja lê. Realtime habilitado (alerta na tela).
- `eventos.ts`: `HSD` → grava a disputa pendente; `HSS` → fecha; `CAR`/`CAN` de origem do
  cliente passam a gravar o motivo em `pedidos.origem_dados` (mostrar "cancelado pelo cliente: ...").
- RPC só-service-role pra gravar/fechar a disputa (idempotente, como as de pedido).
- Admin > Pedidos: pedido com disputa pendente ganha faixa vermelha "Cliente pediu cancelamento —
  expira em mm:ss" com **Aceitar** / **Recusar** (motivo obrigatório) e o som de alerta.
  Rota `POST /api/integracoes/ifood/disputa` (admin da loja) → `POST /order/v1.0/disputes/{id}/accept|reject`.
- Sandbox: não sei se o portal simula um pedido de cancelamento do cliente. **A verificar**
  (menu Testes do Portal do Desenvolvedor). Sem simulador, o tratamento fica escrito contra o
  formato documentado e validado só quando aparecer um caso real (a mesma cautela do mapper de pedido).

## 4B — Loja aberta/fechada e item pausado

Verificado lendo a loja de teste: `GET /merchant/v1.0/merchants/{id}/status` (aberta/fechada,
motivos), `.../interruptions` (pausas), `.../opening-hours` (horários).

- **Aberta/fechada (Trailler → iFood, opcional por loja).** Coluna nova
  `loja_integracoes.sincronizar_aberto boolean default false` (+ `interrupcao_id`). O poller,
  a cada ciclo, compara `loja_config.aberto` com o status do iFood: fechada aqui e aberta lá →
  `POST .../interruptions` (motivo "Loja fechada", até o fim do dia, limite do iFood: 1 min a
  7 dias, sem sobrepor); aberta aqui e com nossa pausa ativa → `DELETE .../interruptions/{id}`.
  Reconciliar (em vez de só reagir ao clique) cobre pausa que expirou e falha de rede.
  Nunca mexemos nos horários do iFood nem em pausa que o lojista criou por lá.
- **Item pausado.** O botão "Disponível hoje" de um produto com `ifood_item_id` passa a chamar
  `PATCH /catalog/v2.0/merchants/{m}/items/status` (AVAILABLE/UNAVAILABLE) ANTES de gravar
  aqui; falha no iFood → erro na tela, nada muda. Só itens importados (com `ifood_item_id`).
  Opções (complementos) pausadas: fica pra depois.
- Testes: loja de teste do iFood (status lido e alterado lá), nunca loja real sem aviso.

## 4D — Pizza (investigada; implementação adiada)

**Como criar pizza no iFood (descoberto na loja de teste, 2026-09-30):** é o mesmo
`PUT /catalog/v2.0/merchants/{m}/items`, mas com `item.type = "PIZZA"` e SEM `categoryId`
(o iFood cria a categoria `template: PIZZA` sozinho; com `type: DEFAULT` exige `categoryId`, e
uma categoria PIZZA criada à mão é rejeitada pelo `PUT`). O item leva 4 grupos com
`optionGroupType` `SIZE`, `CRUST`, `EDGE` e `TOPPING`; opções de tamanho levam `fractions`
(ex.: `[1,2]` = inteira ou meio a meio); e **cada sabor precisa estar ligado a TODOS os
tamanhos** via `contextModifiers: [{catalogContext: "DEFAULT", parentOptionId: <id do
tamanho>, status, price: {value}}]` — é o preço do sabor naquele tamanho.

**Como a pizza volta na leitura** (`categories?includeItems=true`): item normal, com
`optionGroups` (Tamanho, Massa, Borda, Sabores — sem `optionGroupType` nem `fractions` na
leitura, só nome/min/max/opções) e um bloco `customizationModifiers` com uma linha por
(sabor × tamanho): `{customizationOptionId: <sabor>, parentCustomizationOptionId: <tamanho>,
price}`. Ou seja: o preço do sabor **varia por tamanho** (na amostra: Calabresa +5 na pequena e
na grande, Mussarela +7), e quais opções são tamanhos só se deduz por essas referências.

**Por que NÃO implementei:** o Trailler já modela tamanhos (`produto_tamanhos`) e grupos com
mínimo/máximo (Massa, Borda), mas **não preço de opção por tamanho**, nem a regra de preço do
meio a meio (o iFood tem modos soma/maior valor/média que a leitura não mostra). Importar pizza
sem isso cobraria o cliente errado. O correto seria: tabela de preço por (opção, tamanho),
`criar_pedido` precificando pela escolha de tamanho, tela do produto e editor do admin com esse
preço, regra de meio a meio e a comanda — trabalho grande, em RPC de pagamento, para um
recurso que nenhum lojista atual usa (o Trailer do Erivan vende espeto e lanche).
**Decisão: manter a importação ignorando categorias PIZZA com aviso (já é assim) e retomar
quando houver um lojista de pizzaria.** O formato acima e o exemplo da loja de teste ficam
registrados pra isso. Dados de teste no iFood de teste: item "Pizza (teste)" e categorias
"Pizza (teste)" / "Pizzas (teste Trailler)".

## Decisões abertas

- **D1 (4C)**: o portal tem simulador de cancelamento pelo cliente? (se não, validar só com caso real).
- **D2 (4B)**: sincronizar aberto/fechado ligado por padrão ou desligado (proposto: desligado,
  o lojista liga em Integrações)?
- **D3 (4D)**: decidida: adiar pizza (ver seção 4D).
