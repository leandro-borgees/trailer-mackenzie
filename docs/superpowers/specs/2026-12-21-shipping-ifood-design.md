# Shipping do iFood, modo "fora da plataforma" (Sob Demanda): desenho

Data: 21/12/2026. Pesquisa e critérios: `docs/plano-shipping-ifood.md`. Estado: **desenho aguardando aprovação do dono; nada codado.**

## Intenção
Deixar o lojista chamar um **entregador do iFood** para pedidos de entrega feitos no site do Trailler (pagos online), com cotação antes, rastreio do iFood para o cliente
e andamento no painel. Serve também de **entrega parceira com rastreio** (itens 10 a 12 do plano), sem carteira pré-paga (o frete é cobrado do lojista pelo iFood).
Meta imediata: cumprir os critérios de homologação do módulo Shipping (orderType DELIVERY, IMMEDIATE, salesChannel POS).

## Não-objetivos
- Modo "na plataforma" (`requestDriver` em pedido iFood): fica para depois.
- Chamada automática de entregador (começa manual, por botão).
- Pedido pago na entrega (`payments` offline): só pedido pago online (não se envia `payments`).
- Agendamento (`preparationTime` fica o tempo de preparo da loja, não pedido agendado).

## Abordagens consideradas
1. **Botão no pedido (escolhida):** na Gestão > Pedidos, pedido de entrega do site (pago, em preparo/pronto) ganha "Chamar entregador iFood": mostra a cotação (valor, distância, prazo), o lojista confirma e o pedido é registrado. Dono do custo vê o frete antes; fácil de gravar em vídeo; sem surpresa de cobrança.
2. Automático ao pagar: menos cliques, mas cobra frete sem o lojista ver e depende de a cotação (válida ~24 h) acertar sempre; deixar para uma 2ª etapa, ligado por chave por loja.
3. Só no checkout do cliente (taxa vem do iFood): muda `criar_pedido_entrega` e a regra de taxa/margem da Fase 7; risco alto, fora do escopo.

## Desenho (abordagem 1)
- **Módulo:** novo `shipping` em `IFOOD_MODULOS_ATIVOS` (`modulos.ts`); sem ele nada aparece. Só em loja com conta iFood "conectada" (usa `merchant_id` e o token da conexão).
- **Cliente:** `src/lib/ifood/shipping.ts` (puro + chamadas): `cotarEntrega(conexao, lat, lng)`, `registrarPedidoExterno(...)`, `cancelamentoMotivos(orderId)`, `cancelar(orderId, motivo, codigo)`, `confirmarEndereco`, `pedirMudancaEndereco`, `aceitar/recusarMudanca`, `rastrear`, `nivelDeConfianca`. Erros 400 traduzidos para o lojista (pt-BR) por tabela de códigos (HighDemand, OffOpeningHours, ServiceAreaMismatch, ...), retry com backoff + jitter só em 5xx/timeout, **`idempotency-key`** nas operações que mudam estado, log de cada tentativa.
- **Mapeamento do pedido** (`montarPedidoExterno`, puro e testado): cliente (nome ≤50, telefone CUSTOMER com DDD+número), endereço (CEP, número, rua ≤50, bairro, cidade, UF, coordenadas), itens (id, nome ≤50, quantidade, preços), `merchantFee` = taxa de entrega cobrada do cliente, `quoteId`, `preparationTime` = tempo de preparo da loja; **sem `payments`** (pago online).
- **Banco:** sem tabela nova. Guarda em `pedidos.entrega_dados` (já existe, jsonb) `{provedor:"ifood", id, trackingUrl, quoteId, valorFrete, nivelConfianca, codigoEntrega?}`; migration só se precisar de índice/RPC service_role para atualizar por evento. Mudança de estado do pedido reaproveita `atualizar_entrega_pedido` (a_caminho/entregue).
- **Eventos:** o polling atual passa a reconhecer os eventos de entrega do pedido externo (formato do código a **confirmar com um evento real**; o JSON cru já é guardado em `ifood_eventos`): atribuído/ASSIGN_DRIVER, código de confirmação (`DELIVERY_DROP_CODE_REQUESTED`, `metadata.CODE`), em trânsito, concluído, cancelado, mudança de endereço (pedida/aceita/negada/confirmada), cancelamento (pedido/falha). Acha o pedido por `entrega_dados.id`.
- **Telas:** (a) painel do pedido: botão, cotação, estado ("procurando entregador", entregador, em trânsito, entregue), código de entrega, cancelar (motivos de `/cancellationReasons`, nunca fixos), responder mudança de endereço em até 15 min; (b) cliente: link de rastreio do iFood no acompanhamento do pedido (OTP/endereço pelo iFood); (c) nada novo em Configurações na 1ª versão.
- **Operação (critérios não funcionais):** alerta para >5 falhas seguidas, endpoint >30 s e erro >5% reaproveitando `eventos_saude`/`registrarFalha`; logs por 30 dias (já existem `ifood_eventos`/`eventos_saude`: conferir retenção).

## O que depende do dono / do iFood
1. **Serviço Sob Demanda contratado** no Portal do Parceiro > Serviços para a loja de teste (sem isso o iFood devolve `MerchantEasyDeliveryDisabled`).
2. Endereço da loja de teste dentro de área de cobertura iFood (a loja de teste fica no Acre: pode dar `ServiceAreaMismatch`/`OriginNotFound`; se der, pedir ao iFood uma loja de teste com cobertura).
3. Mesmo app de teste, com o módulo Shipping marcado, e depois o chamado de homologação.

## Riscos
- Pedido registrado dispara cobrança de frete real? No ambiente de teste o iFood não cobra; em produção sim: a tela mostra o valor antes de confirmar e pede confirmação.
- Eventos Shipping com formato diferente do Orders: tratar como desconhecido (só registra) até validar.
- Cotação vale ~24 h e o pedido vale 8 h para endereço/cancelamento: telas mostram o prazo.

## Fora do que li (a conferir antes de codar cada parte)
Página "Boas práticas e troubleshooting" e o formato real dos eventos de entrega.
