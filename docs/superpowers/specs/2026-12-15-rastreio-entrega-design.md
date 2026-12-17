# Rastreio ao vivo da entrega própria (v1)

Aprovado pelo dono em 15/12/2026 (opção "link no navegador").

**Objetivo:** quando a loja marca "Saiu para entrega", o cliente é avisado e vê o entregador no mapa com previsão em minutos, como na 99Food.

## Abordagens
- **A. Link no navegador do entregador (escolhida).** Sem app. Limite: só envia GPS com a página aberta e a tela ligada.
- B. App gratuito de rastreio (Traccar). Funciona em segundo plano, mas cada entregador instala e configura.
- C. App nativo nosso. Melhor, caro demais pra v1.

## Desenho
1. Painel > Pedidos, coluna "Em entrega", pedido de entrega própria: **Mandar pro entregador** (WhatsApp com link assinado, 12 h, preso ao pedido) e **Avisar cliente** (WhatsApp com o link da tela do pedido).
2. `/entregar/<token>`: sem login, botão "Iniciar entrega", `watchPosition` + Wake Lock, envia a posição para `/api/entrega/rastreio/posicao`.
3. `entrega_rastreio` guarda só a última posição. Escrita só pela RPC `registrar_posicao_entrega` (service_role, só enquanto `a_caminho`); leitura por RLS (dono do pedido ou admin da loja); trigger em `pedidos` apaga a linha quando sai de `a_caminho` (entregue, cancelado).
4. Tela do pedido do cliente: enquanto `a_caminho`, consulta a posição a cada 8 s, mapa Leaflet + tiles do OpenStreetMap, ETA = linha reta × 1,4 a 22 km/h. Sem ETA se o endereço só foi achado pelo CEP ou se a posição tem mais de 90 s.
5. Push: botão "Me avise sobre este pedido" grava `push_subscriptions.avisos_pedido = true`, sem ligar as promoções. `avisar-entrega` envia a quem tem esse campo ou `notificacoes_cardapio`.

## Fora da v1
Segundo plano, rota/trânsito real, WhatsApp automático, pedidos do iFood, várias entregas num link só.
