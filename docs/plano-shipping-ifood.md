# Shipping do iFood: o que é e critérios de homologação

Lido em 21/12/2026 nas páginas públicas do Portal do Desenvolvedor (Shipping: Introdução, Pedidos fora da plataforma, Critérios
de homologação). Resumo próprio. Slugs reais: `modules/shipping/intro|inside|outside|homologacao` (e `workflow`, `endpoints` por conferir).
**Ainda NÃO lidos por inteiro:** "Pedidos na plataforma" (`inside`), "Como funciona", "Boas práticas" e "Endpoints"; a página `outside` foi lida só até o início do registro do pedido (restam ~20 mil caracteres: código de confirmação, endereço, cancelamento, confiança).

## O que o módulo faz
Pede **entregador do iFood** para a loja que tem frota própria (pico, frota indisponível, expansão). Dois modos:
- **Na plataforma** (`POST /shipping/v1.0/orders/{orderId}/requestDriver`): pedido do iFood que já existe; só precisa do `orderId`. Fluxo de 3 etapas (disponibilidade, solicitar, rastrear). Entregador alocado de forma assíncrona.
- **Fora da plataforma** ("Sob Demanda", `POST /shipping/v1.0/merchants/{merchantId}/orders`): pedido criado em sistema externo (site próprio, WhatsApp), cria o pedido e contrata a entrega do iFood ao mesmo tempo. É o caso do pedido de entrega do site do Trailler.
- Pré-requisitos: contratar o serviço no Portal do Parceiro > Serviços; só pedido `DELIVERY`; validar cobertura antes. Merchant "fullservice" já tem logística iFood (o módulo é para frota própria).

## Fluxo "fora da plataforma" (5 etapas)
1. `GET /merchants/{m}/deliveryAvailabilities?latitude&longitude`: cotação (`id` = `quoteId`, válida ~24 h), valor (`quote.grossValue/discount/raise/netValue`), distância (m), tempos mín/máx (s), formas de pagamento aceitas. Erros 400 com código: DeliveryDistanceTooHigh (~10 km), OffOpeningHours, ServiceAreaMismatch, HighDemand, UnavailableFleet, NRELimitExceeded, MerchantStatusAvailability, InvalidPaymentMethods, OriginNotFound, BadRequestMerchant. 500: retry com backoff.
2. `POST /merchants/{m}/orders`: registra o pedido e aloca entregador sozinho; devolve id do pedido + URL de rastreio. Assíncrono. Código de confirmação: telefone do cliente `type: CUSTOMER` (código = 4 últimos dígitos, entregador pede ao cliente) ou `type: STORE` (sem código, só com autorização). Recusa do cliente pode cancelar sem reembolso. Sem a página de rastreio do iFood é preciso escutar o evento do código de entrega (`DELIVERY_DROP_CODE_R…`, nome completo por ler).
3. Endereço: `POST /orders/{id}/userConfirmAddress` ou `deliveryAddressChangeRequest` (eventos `DELIVERY_ADDRESS_CHANGE_*`, resposta 202).
4. Cancelar: `POST /orders/{id}/cancel` (evento `CANCELLATION_REQUESTED`, 202).
5. Nível de confiança da entrega.
- Rastreio: `GET /tracking` só funciona depois do evento `ASSIGN_DRIVER` (antes, 404).

## Critérios de homologação (página oficial, processo igual ao dos outros módulos)
Funcionais: polling a cada 30 s + acknowledgment logo após processar + deduplicação por `eventId` (já temos, vêm do Orders/Events); pedidos Sob Demanda
`DELIVERY` + `IMMEDIATE` + `salesChannel POS` (confirmar dentro do sistema e validar dados de entrega antes); cancelamento com motivos dinâmicos de
`/cancellationReasons` (nunca fixos); sincronizar status (cancelado pelo cliente, pelo iFood, por terceiros); aceitar/rejeitar mudança de endereço
dentro do prazo; código de coleta (`pickupCode` presente e confirmação do entregador antes de marcar retirado).
Não funcionais: renovar token ~5 min antes; respeitar rate limit, fila e backoff em 429; retry exponencial com jitter (1, 2, 4, 8 s; 3 a 5 tentativas) e log de
cada tentativa; **`idempotency-key`** em operações que mudam estado (cancelar, confirmar); log com orderId/eventId/horário/status por 30 dias;
alertas (>5 falhas de polling seguidas, endpoint >30 s, erro >5%, token sem renovar); métricas de sucesso e latência.
Recomendados: comanda impressa e `delivery.observations` em destaque.
Processo: documento descrevendo como cada critério é atendido, exemplos de log, métricas e desvios com justificativa; time do iFood revisa código e
arquitetura, roda testes e responde em até 5 dias úteis; aprovado, recebe credenciais de produção. Quem usa também Orders (nosso caso) deve cumprir os
critérios de Orders além destes.

## O que já temos / o que falta (a confirmar na leitura das páginas restantes)
Temos: polling, ack, dedup, motivos de cancelamento dinâmicos, sincronização de status, código de coleta, renovação de token, logs de eventos.
Falta: cliente do Shipping (`src/lib/ifood/`), cotação no checkout de entrega do site, registro do pedido externo, rastreio (reaproveitar o mapa), endereço,
cancelamento, `idempotency-key`, alertas, tela de configuração, e um merchant de teste com o serviço Sob Demanda habilitado.
