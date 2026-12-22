Olá, Lucas. Obrigado pela análise. Corrigimos os pontos e seguem as evidências (horários de Brasília, 22/12/2026).

**Cenário 2 (pedido que nasceu no iFood): implementado e executado.**
Pedido de teste #3925 (id b7fad7ed-63b4-41bd-ad76-35523f59978c), loja de testes 1b34eedb-9bf3-4cb2-8a92-593fbfd26304, vídeo gravado no nosso painel a partir das 11:35:47:
- 11:35:56: GET /shipping/v1.0/orders/{orderId}/deliveryAvailabilities, 200.
- 11:36:01: POST /shipping/v1.0/orders/{orderId}/requestDriver, 202. Eventos REQUEST_DRIVER e REQUEST_DRIVER_SUCCESS recebidos às 11:36:04 e confirmados.
- 11:36:11: POST /shipping/v1.0/orders/{orderId}/cancelRequestDriver, 202. Eventos DELIVERY_CANCELLATION_REQUESTED e DELIVERY_CANCELLATION_REQUEST_ACCEPTED recebidos às 11:36:12 e confirmados.
Observação: pedidos de teste gerados pelo Portal do Desenvolvedor não aparecem no Gestor de Pedidos do Portal do Parceiro, por isso o vídeo mostra o nosso painel e os eventos/log da API comprovam o reflexo no iFood.
Vídeo deste cenário: https://drive.google.com/file/d/1HpAOAI8yceSAqJvG03XJ7zraESHituu1/view?usp=sharing.

**Cenário 1 (polling e acknowledgment).**
O polling roda a cada 30 s e o /acknowledgment é enviado logo após gravar os eventos. Enviamos agora o export dos logs com a janela completa, incluindo /events/polling e /acknowledgment junto com o Shipping: [ARQUIVO/LINK].

**Cenário 4 (aceitar/negar mudança de endereço).**
Implementado: ao receber DELIVERY_ADDRESS_CHANGE_REQUESTED o painel mostra o pedido do cliente com a contagem de 15 min e os botões Aceitar (acceptDeliveryAddressChange) e Recusar (denyDeliveryAddressChange). Os eventos têm teste automatizado.
Não conseguimos executar contra o sandbox: a página de rastreio (meupedido.ifood.com.br) de uma entrega registrada na loja de testes não oferece a opção de alterar o endereço, e o sandbox não atribui entregador (confirmado pelo suporte).
Perguntas: (1) existe forma de gerar a solicitação de mudança de endereço no sandbox? (2) Se não, podem aceitar para este cenário a evidência por testes automatizados e pela tela do painel?

Atenciosamente,
Leandro Borges de Souza
