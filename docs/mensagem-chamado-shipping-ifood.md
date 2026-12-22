Olá, Lucas. Obrigado pela análise. Corrigimos os pontos apontados e seguem as evidências (horários de Brasília, UTC-3, em 22/12/2026; nos logs os horários estão em UTC, ou seja, 11:35 aqui = 14:35 UTC).

**Cenário 1: polling de eventos e acknowledgment**
- Consultamos /events/v1.0/events:polling a cada 30 segundos, com o header x-polling-merchants.
- Enviamos /events/acknowledgment logo depois de processar cada lote de eventos (nos logs, cerca de 0,2 a 0,3 s depois do polling que retornou 200).
- O log em anexo cobre 14:13 a 14:42 UTC (11:13 a 11:42 em Brasília): polling a cada 30 s (204 sem eventos, 200 com eventos) e o acknowledgment correspondente (202).
- Existem também consultas extras poucos segundos depois de uma ação nossa (por exemplo, às 14:35:47 e 14:36:04 UTC). São propositais, para confirmar rápido os eventos gerados pela ação; o ciclo de 30 s continua igual.
Logs (.json): [LINK DO ARQUIVO DE LOGS]

**Cenário 2: pedido originado dentro da plataforma iFood**
Pedido de teste #3925 (orderId b7fad7ed-63b4-41bd-ad76-35523f59978c), loja de testes 1b34eedb-9bf3-4cb2-8a92-593fbfd26304. Vídeo gravado no nosso painel a partir das 11:35:47:
- 11:35:56: GET /shipping/v1.0/orders/{orderId}/deliveryAvailabilities, 200.
- 11:36:00: nova consulta de deliveryAvailabilities, 200 (o servidor cota de novo antes de pedir, para confirmar o valor).
- 11:36:01: POST /shipping/v1.0/orders/{orderId}/requestDriver, 202. Eventos REQUEST_DRIVER e REQUEST_DRIVER_SUCCESS recebidos às 11:36:04 e confirmados.
- 11:36:11: POST /shipping/v1.0/orders/{orderId}/cancelRequestDriver, 202. Eventos DELIVERY_CANCELLATION_REQUESTED e DELIVERY_CANCELLATION_REQUEST_ACCEPTED recebidos às 11:36:12 e confirmados.
Observação: pedidos de teste gerados pelo Portal do Desenvolvedor não aparecem no Gestor de Pedidos do Portal do Parceiro. Por isso o vídeo mostra o nosso painel, e os eventos recebidos e os logs da API comprovam o reflexo no iFood.
Vídeo: https://drive.google.com/file/d/1HpAOAI8yceSAqJvG03XJ7zraESHituu1/view?usp=sharing

**Cenário 4: aceitar ou negar a solicitação de alteração de endereço**
Está implementado: ao receber DELIVERY_ADDRESS_CHANGE_REQUESTED, o painel mostra a solicitação do cliente com a contagem de 15 minutos e os botões Aceitar (acceptDeliveryAddressChange) e Recusar (denyDeliveryAddressChange). O tratamento dos eventos de endereço tem teste automatizado.
Não conseguimos executar contra o sandbox: a página de rastreio (meupedido.ifood.com.br) de uma entrega registrada na loja de testes não oferece a opção de alterar o endereço, e o sandbox não atribui entregador (confirmado pelo suporte do iFood em chamado anterior).
Perguntas:
1. Existe alguma forma de gerar a solicitação de alteração de endereço no sandbox?
2. Se não, podem aceitar, para este cenário, a evidência por testes automatizados e pela tela do painel?

Ficamos à disposição.
Atenciosamente,
Leandro Borges de Souza
