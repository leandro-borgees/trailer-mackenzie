Olá, Lucas. Obrigado pela análise. Corrigimos os pontos e seguem as evidências (horários de Brasília, 22/12/2026).

**Cenário 2 (pedido que nasceu no iFood): implementado e executado.**
Pedido de teste #7126 (id 1fd50eda-3831-4902-860a-53b1f73c512a), loja de testes 1b34eedb-9bf3-4cb2-8a92-593fbfd26304:
- 10:21:36: GET /shipping/v1.0/orders/{orderId}/deliveryAvailabilities, 200 (R$ 8,99).
- 10:21:49: POST /shipping/v1.0/orders/{orderId}/requestDriver, 200/202. Eventos REQUEST_DRIVER e REQUEST_DRIVER_SUCCESS recebidos às 10:21:52 e confirmados.
- 10:22:13: POST /shipping/v1.0/orders/{orderId}/cancelRequestDriver, 202. Eventos DELIVERY_CANCELLATION_REQUESTED e DELIVERY_CANCELLATION_REQUEST_ACCEPTED recebidos e confirmados.
Vídeo deste cenário: [LINK DO DRIVE].

**Cenário 1 (polling e acknowledgment).**
O polling roda a cada 30 s e o /acknowledgment é enviado logo após gravar os eventos. Enviamos agora o export dos logs com a janela completa, incluindo /events/polling e /acknowledgment junto com o Shipping: [ARQUIVO/LINK].

**Cenário 4 (aceitar/negar mudança de endereço).**
Implementado: ao receber DELIVERY_ADDRESS_CHANGE_REQUESTED o painel mostra o pedido do cliente com a contagem de 15 min e os botões Aceitar (acceptDeliveryAddressChange) e Recusar (denyDeliveryAddressChange). Os eventos têm teste automatizado.
Não conseguimos executar contra o sandbox: a página de rastreio (meupedido.ifood.com.br) de uma entrega registrada na loja de testes não oferece a opção de alterar o endereço, e o sandbox não atribui entregador (confirmado pelo suporte).
Perguntas: (1) existe forma de gerar a solicitação de mudança de endereço no sandbox? (2) Se não, podem aceitar para este cenário a evidência por testes automatizados e pela tela do painel?

Atenciosamente,
Leandro Borges de Souza
