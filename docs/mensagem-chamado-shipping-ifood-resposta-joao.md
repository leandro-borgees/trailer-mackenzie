Olá, João Paulo. Obrigado, a orientação resolveu: contratamos a Entrega Sob Demanda na loja de testes e a opção de alterar o endereço passou a aparecer na página de rastreio. Seguem as evidências do cenário 4 (pedidos externos, 22/12/2026, horários de Brasília, merchantId 1b34eedb-9bf3-4cb2-8a92-593fbfd26304).

**Aceitar a alteração** (entrega d17dc112-c9db-400d-ae88-998ad0f18f41)
- 15:14:18: evento DELIVERY_ADDRESS_CHANGE_REQUESTED recebido (número 50 para 52, complemento "Casa 2").
- 15:14:56: aceite enviado pelo nosso painel (acceptDeliveryAddressChange).
- 15:15:00: evento DELIVERY_ADDRESS_CHANGE_ACCEPTED recebido.
Gravação: (link enviado no chamado)

**Recusar a alteração** (entrega 1431e385-b78b-4ee1-a867-96e328f2eed2)
- 15:17:48: evento DELIVERY_ADDRESS_CHANGE_REQUESTED recebido.
- 15:17:55: recusa enviada pelo nosso painel (denyDeliveryAddressChange).
- 15:17:58: evento DELIVERY_ADDRESS_CHANGE_DENIED recebido.
Gravação: (link enviado no chamado)

Logs HTTP (.json): (link enviado no chamado)

Atenciosamente,
Leandro Borges de Souza
