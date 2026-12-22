# Homologação do Shipping do iFood (pedido fora da plataforma / Sob Demanda)

Documento para a submissão (etapa 3 do processo). Versão de 22/12/2026, com 4 vídeos de evidência anexos.
Critérios: página "Critérios de homologação" do módulo Shipping (developer.ifood.com.br). Quem também usa Orders cumpre os critérios de Orders, já aprovados em 17/12/2026.

## Solução
Trailler (MesaViva) é um sistema de pedidos para lojas, com cardápio próprio. Quando um pedido de **entrega** feito no site da loja é pago, o lojista, no painel (Gestão > Pedidos), clica em **"Chamar entregador iFood"**:
1. O sistema cota (`GET /merchants/{m}/deliveryAvailabilities`) e mostra ao lojista o frete que o iFood cobra, a distância e o prazo.
2. Só depois do "Confirmar" registra o pedido (`POST /merchants/{m}/orders`, `DELIVERY`, `IMMEDIATE`, `POS`, sem `payments` porque o cliente já pagou online) e o iFood aloca o entregador.
3. O painel acompanha por eventos (polling), mostra rastreio, código de entrega, confiança da entrega e permite cancelar ou responder mudança de endereço.
O cliente vê o link de rastreio do iFood na tela do pedido. Não há chamada automática: toda chamada que gera cobrança parte de um clique do lojista, com o valor visível.

## Como cada critério é atendido

### Funcionais
| Critério | Como atendemos |
|---|---|
| Polling a cada 30 s | Job `pg_cron` chama a rota de polling a cada 30 s (mesma rota do Orders/Events), com `x-polling-merchants`. Os eventos de entrega vêm no mesmo polling. |
| Acknowledgment logo após processar | Todos os eventos são gravados em `ifood_eventos` e confirmados (`/acknowledgment`) em um único lote no mesmo ciclo. Evento que falhou ao processar é reprocessado por até 8 h. |
| Deduplicação por eventId | `ifood_eventos` tem chave única no id do evento; reentrega é descartada. A aplicação do evento ao pedido também é idempotente (repetir não muda nada de novo). |
| `DELIVERY` + `IMMEDIATE` + `POS`; confirmar e validar dados antes | O corpo é montado e validado no servidor ANTES de reservar o pedido e de chamar o iFood (`shipping-corpo.ts`): nome (50), telefone (DDI/DDD/número), CEP, coordenadas, endereço e itens; erro volta ao lojista em português e nada é enviado. O iFood confirma sozinho (evento `CONFIRMED` processado). |
| Cancelamento com motivos dinâmicos | A lista vem de `GET /orders/{id}/cancellationReasons` a cada abertura da janela (nunca fixa); lista vazia (204) = botão informa que não dá mais para cancelar. O servidor revalida o motivo escolhido contra a lista do iFood antes de cancelar. |
| Sincronização de status | `CANCELLED` (por cliente, iFood ou terceiros), `CANCELLATION_REQUESTED`, `CANCELLATION_REQUEST_FAILED`, `ASSIGN_DRIVER`, `DELIVERY_IN_TRANSIT`, `DELIVERY_CONCLUDED`, `DELIVERY_CANCELLED` atualizam o estado da entrega e do pedido (`entrega_ifood_aplicar`). Só movem o pedido para "Em entrega"/"Entregue" os eventos de trânsito e conclusão do entregador. |
| Mudança de endereço | `DELIVERY_ADDRESS_CHANGE_REQUESTED` mostra aviso com contagem do prazo de 15 min e botões Aceitar/Recusar (`acceptDeliveryAddressChange` / `denyDeliveryAddressChange`). |
| Código de entrega / segurança | `DELIVERY_DROP_CODE_REQUESTED` (`metadata.CODE`) é mostrado ao lojista e ao cliente; `GET /safeDelivery` (nível de confiança) aparece no painel; o pedido só vira "Entregue" com o evento de conclusão do entregador. |

### Não funcionais
| Critério | Como atendemos |
|---|---|
| Renovação de token | Token renovado antes de vencer e uma única vez por conta (`getAccessToken`); se a renovação falha, a conta é marcada com status "erro" e a mensagem "Reconecte a loja" (`auth.ts`), visível em Integrações; renovações concorrentes são tratadas (só grava se o refresh token ainda é o mesmo). |
| Rate limit | Chamadas do Shipping são manuais (1 por clique); 429 com `Retry-After` curto é respeitado. Nenhum loop de chamadas. |
| Retry com backoff exponencial e jitter | `repetirSeTemporario`: 3 tentativas, espera 0,5 s × 2ⁿ + jitter de até 20%, só para 5xx, falha de rede e 429. Cotação repete `HighDemand` (400) com 1, 2 e 4 s. Cada tentativa fica no log. 4xx nunca é repetido (exceto o `cancellationCode`, abaixo). |
| `idempotency-key` | Enviado em todo POST que muda estado: registrar (`<pedido>:<cotação>`), cancelar (`<entrega>:cancelar`), responder endereço (`<entrega>:aceitar|negar:<versão>`), confirmar endereço. Além disso, uma reserva no banco impede dois cliques/abas de criarem duas corridas (`entrega_ifood_iniciar`). |
| Logs com orderId, eventId, horário e status, por 30 dias | Cada operação grava uma linha em `ifood_shipping_operacoes` (operação, pedido, entrega, status HTTP, duração, erro) e uma linha JSON no log da Vercel. Todo evento recebido fica em `ifood_eventos` com o JSON cru. Nada é apagado antes de 30 dias (não há rotina de limpeza). |
| Alertas | Falhas do Shipping (5xx/rede) vão para `eventos_saude` e, se configurado, para o webhook de alerta; tela `/super-admin/saude` mostra: polling PARADO (sem sinal há mais de 3 min), últimas falhas e métricas do Shipping com erro > 5% e p95 > 30 s em vermelho. Falha de renovação de token deixa a conta em "erro" (Integrações). |
| Métricas | Painel "Entrega do iFood (Shipping), últimas 24 h": total, falhas, taxa de erro, mediana e p95 por operação. |

### Recomendados
- **Observações de entrega / comanda:** a comanda impressa já traz endereço, referência, itens e horário. A observação de cada item do pedido sai na comanda (`OBS:`), tanto na impressão ESC/POS quanto na janela. O pedido de entrega não tem campo geral de observação ao entregador.

## Testes feitos (loja de teste do iFood, produção do Trailler, 22/12/2026)
- Cotação: R$ 12,99, 1,1 km, 25 a 35 min. Endereço a mais de 10 km: iFood recusou com `DeliveryDistanceTooHigh` e a tela mostrou a mensagem em português.
- Chamar entregador: `POST /orders` aceito; recebidos `PLACED` e `CONFIRMED` (eco da entrega, ignorado como pedido comum) com `salesChannel: POS`.
- Atualizar (`/tracking`, `/safeDelivery`): confiança "HIGH". `/tracking` antes de `ASSIGN_DRIVER`: 404 tratado sem erro.
- Cancelamento com motivo da lista (817): aceito; evento `CANCELLED` (código curto `CAN`) processado; estado "cancelada"; chamar de novo depois do cancelamento funcionou.
- Reprocessar o mesmo evento não alterou o pedido.

## Desvios e pendências (com justificativa)
1. **`cancellationCode`:** a página mostra número, mas o iFood só aceita o código em texto (como vem de `cancellationReasons`); confirmado pelo suporte do iFood em chamado de dúvida. Enviamos sempre em texto.
2. **Eventos de entregador não exercitados:** o ambiente de teste não atribuiu entregador (sem `ASSIGN_DRIVER`, trânsito ou conclusão em 2 minutos). Esses tratamentos estão cobertos por testes automatizados com o formato da documentação, não por evento real. O suporte do iFood informou que não é possível forçar a atribuição no ambiente de teste e que esses eventos podem ser validados por testes automatizados e logs.
3. **Mudança de endereço:** implementada conforme a documentação, não exercitada (depende do app do cliente do iFood).
4. **Nome do cabeçalho de idempotência:** enviamos `Idempotency-Key` (nome da página de boas práticas) e também `x-idempotency-key`.
5. **Pedido de eco:** o iFood publica a entrega como pedido comum (`PLACED`/`CONFIRMED`, mesmo id); o sistema reconhece o id e não cria pedido duplicado.

## Exemplos de log (reais, tabela `ifood_shipping_operacoes`, 22/12/2026, horário de Brasília)
| Hora | Operação | OK | HTTP | Duração |
|---|---|---|---|---|
| 07:09:23 | cotar | sim | 200 | 432 ms |
| 07:09:34 | registrar | sim | 200 | 1082 ms |
| 07:09:38 | atualizar | sim | 200 | 530 ms |
| 07:09:40 | motivos | sim | 200 | 276 ms |
| 07:09:41 | cancelar (motivo 801) | sim | 200 | 693 ms |

Cada linha também guarda pedido, entrega e erro (vazio aqui). O mesmo registro sai como JSON no log da Vercel.
Eventos recebidos (tabela `ifood_eventos`): `PLC/PLACED`, `CFM/CONFIRMED`, `CAN/CANCELLED`, todos processados sem erro.
## Vídeos anexos (gravados em 22/12/2026, loja de teste, produção)
1. `2026-12-22 07-36-00.mp4` — **Cotar e chamar:** detalhe do pedido de entrega, cotação (frete R$ 12,99, 1,1 km, 25 a 35 min), confirmação e "Procurando entregador" com o link de rastreio.
2. `2026-12-22 07-39-12.mp4` — **Acompanhar:** botão Atualizar (confiança da entrega "alta") e a página de rastreio do iFood ("Esta entrega é rastreável").
3. `2026-12-22 07-49-55.mp4` — **Cancelar:** lista dinâmica de 10 motivos vinda do iFood, escolha do motivo e cancelamento. Cancelar o pedido cancela a corrida no iFood antes; no fim, pedido "cancelado" e entrega "cancelada".
4. `video_4.mp4` — **Métricas e saúde:** polling do iFood OK e quadro "Entrega do iFood (Shipping), últimas 24 h": cotar, registrar, atualizar, motivos e cancelar, 0% de erro, p95 máximo de 1082 ms.

Eventos do entregador (ASSIGN_DRIVER, trânsito, conclusão) não aparecem nos vídeos: o ambiente de teste não atribui entregador (ver Desvios).
