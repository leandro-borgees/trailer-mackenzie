# Roteiro dos vídeos: homologação do Shipping do iFood

Para gravar na `loja-teste` (nunca no Erivan). Gravação de tela, com narração curta em voz ou texto na tela. Um vídeo por cenário (1 a 3 min cada), nomeados `shipping-01-...`. Comece sempre mostrando a barra de endereço (`.../l/loja-teste/gestao/pedidos`).

## Antes de gravar
1. Entre como lojista em `trailer-mackenzie.vercel.app/mesaviva/entrar`.
2. Em Gestão > Pedidos da `loja-teste`, abra o pedido de teste de entrega pago (X-Burger, R$ 27,00, Bujari, "Rua Principal, 50"). Se ele estiver com a entrega cancelada, tudo bem: dá para chamar de novo.
3. Deixe aberta numa 2ª aba `/super-admin/saude` (métricas do Shipping).

## Vídeo 1: cotar e chamar o entregador
1. Abrir o detalhe do pedido de entrega. Mostrar endereço, itens e que está pago.
2. Clicar em **Chamar entregador iFood**. Mostrar a cotação: frete cobrado pelo iFood, distância e prazo.
3. Clicar em **Confirmar e chamar**. Mostrar a mensagem de sucesso e o estado "entrega chamada" com o código/link de rastreio.
4. Dizer em voz: "o sistema cota antes, só chama depois do clique de confirmação, e o frete é recotado no servidor".

## Vídeo 2: acompanhar e rastrear
1. Clicar em **Atualizar**. Mostrar a confiança da entrega (HIGH) e que o rastreio ainda não tem localização (sem entregador, 404 tratado sem erro).
2. Abrir a tela do pedido do cliente (`/l/loja-teste/pedido/<id>`) e mostrar o link de rastreio do iFood.

## Vídeo 3: cancelar com motivo dinâmico
1. Clicar em **Cancelar entrega**. Mostrar a **lista de motivos** (vem do iFood a cada abertura, 10 itens).
2. Escolher um motivo e confirmar. Mostrar o estado "cancelada".
3. Dizer: "o evento CANCELLED chegou pelo polling e foi processado; o pedido não duplica".
4. Chamar o entregador de novo no mesmo pedido, para mostrar que funciona depois do cancelamento (opcional).

## Vídeo 4: observabilidade (logs, alertas, métricas)
1. Em `/super-admin/saude`, mostrar o painel **Entrega do iFood (Shipping), últimas 24 h**: total, falhas, % de erro, mediana e p95 por operação, e a regra de vermelho (erro > 5%, p95 > 30 s).
2. Mostrar o polling por loja (não está PARADO) e a lista de últimas falhas.
3. Dizer: "cada operação grava pedido, entrega, status HTTP e duração, e fica guardada por mais de 30 dias".

## Vídeo 5 (opcional): polling e eventos
1. No Supabase (tabela `ifood_eventos`), filtrar por `loja_id` da `loja-teste` e mostrar os eventos `PLC`, `CFM`, `CAN` com `processado_em` preenchido logo depois de `recebido_em`.
2. Dizer: "polling a cada 30 s, ack em lote, eventos duplicados são descartados pelo id".

## O que NÃO dá para mostrar (dizer na descrição do chamado)
- Eventos do entregador (ASSIGN_DRIVER, trânsito, conclusão): o teste do iFood não atribui entregador. O suporte confirmou que não dá para forçar; validamos por testes automatizados (`shipping-eventos.test.ts`) e logs.
- Mudança de endereço pelo cliente: depende do app do cliente do iFood; implementado conforme a documentação.

## Depois de gravar
1. Subir os vídeos (ou links) no chamado de homologação, junto com `docs/homologacao-shipping-ifood.md` e o nome da integradora.
2. Completar os trechos entre [colchetes] do documento (prints do painel, métricas e tabelas).
3. Se o analista pedir algo a mais, me passe o texto que eu ajusto.
