# Evidências técnicas – homologação iFood (Trailler)

Gerado em 2026-09-30 a partir do banco do Trailler, loja de teste (`loja-teste`).
Somente leitura; sem dados pessoais de clientes, sem tokens e sem `client_secret`.
Horários em UTC.

## 1. Aplicativo

- Tipo: distribuído (multi-tenant). Cada loja autoriza o app pelo código de vínculo (userCode).
- Módulos em uso: Order, Events, Merchant, Catalog, Widget.
- Polling de eventos a cada 30 s (`pg_cron` + `pg_net` chamando a rota de polling, com acknowledgment).
- Confirmação automática do pedido ativa na loja de teste (`auto_confirmar = true`).

## 2. Conexão da loja (Authentication / Merchant)

| Campo | Valor |
|---|---|
| Status | conectada |
| Loja | conta de teste do Portal do Desenvolvedor (identificação omitida) |
| Último polling registrado | 2026-09-30 18:20:50 |
| Sincronizar aberto/fechado | desligado (opcional, padrão) |

## 3. Eventos recebidos e processados (Order / Events)

Um pedido de teste (cancelado pelo portal antes de chegar ao fim), ciclo registrado na tabela `ifood_eventos` (JSON cru guardado, idempotência por evento):

| Código | Recebido em | Erros de processamento |
|---|---|---|
| PLC (pedido criado) | 2026-09-30 16:00:50 | 0 |
| CFM (confirmado) | 2026-09-30 16:02:26 | 0 |
| DDCR | 2026-09-30 16:02:27 | 0 |
| CAR | 2026-09-30 16:05:07 | 0 |
| CAN (cancelado) | 2026-09-30 16:05:08 | 0 |

- O pedido virou linha em `pedidos` com `origem = 'ifood'` (criado 16:00:37) e terminou `cancelado`.
- DDCR e CAR são apenas registrados e confirmados (ack), sem ação.

## 4. O que NÃO está coberto por evidência no banco

Seja explícito no ticket, para não prometer o que não foi visto:

- RTP, DSP e CON (pronto / despachado / concluído): tratados no código, mas sem evento registrado nesta loja.
- Botões "Pronto" e "Cancelar" pelo painel contra o iFood real (`readyToPickup`, `requestCancellation`).
- Cancelamento negociado (handshake, eventos HSD/HSS): implementado pela documentação, nenhuma disputa real registrada (0 linhas em `ifood_disputas`).

## 5. Itens que dependem de print (anexar manualmente)

- [ ] Gestão > Integrações mostrando "conectada".
- [ ] Gestão > Pedidos com o pedido iFood de teste.
- [ ] Importação do cardápio (prévia e resultado) em Integrações.
- [ ] Item pausado no Trailler e o mesmo item pausado no iFood.
- [ ] Widget autorizado na Gestão (botão flutuante e chat aberto).
- [ ] Logs do job `ifood-poll` no Supabase (intervalo de 30 s, HTTP 200).

Antes de anexar, cubra nome, telefone e endereço de qualquer cliente real nos prints.
