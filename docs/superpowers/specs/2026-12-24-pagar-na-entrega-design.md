# Pagar na entrega ou retirada (desenho, sem código)

Aprovado pelo dono como ideia; desligado por padrão e ligável por loja.

## Por que não foi direto para o código
Hoje `status <> 'aguardando_pagamento'` significa **pago** em todo o sistema: trigger `sincroniza_cliente_e_transacao_pedido`
(gera `transacoes`), `vw_pedidos_admin`, `dashboard/resumo-dia.ts`, `data/conciliacao.ts`, `pagamento/retomar.ts`,
`useCarrinhoPago`/`pix-pendente`, tela do pedido ("Pix confirmado"), nota fiscal, aviso de estorno e relatórios.
Jogar o pedido em `em_preparo` sem pagamento contaria receita que não existe.

## Modelo proposto
- Situação do pagamento separada do status: `pedidos.pagamento_na_entrega boolean` e `pedidos.pago_em timestamptz`
  (online: preenchido na confirmação; na entrega: só quando a loja registrar o recebimento).
- `pagamento_metodo`: acrescentar `dinheiro` e `maquininha`. `pedidos.troco_para numeric` (>= total).
- `loja_config.pagar_na_entrega boolean default false`.
- RPC `pedido_confirmar_na_entrega` (service_role): valida loja ligada, total, telefone; baixa estoque como o pagamento
  confirmado; passa para `em_preparo` sem criar `transacoes`.
- RPC `pedido_registrar_recebimento` (admin da loja): grava `pago_em`, cria a `transacao` e, com caixa aberto, o
  `caixa_movimentos` (combinar com quem cuida do Caixa). Finalizar como `retirado` sem recebimento é recusado.
- Leitores de receita passam a filtrar `pago_em is not null` (backfill nos pedidos antigos antes de trocar o filtro).
  A lista acima é o roteiro; cada item precisa de teste.

## Riscos e freios
- Pedido falso ou não comparecimento: login obrigatório (já é), limite de 1 pedido em aberto sem pagar por cliente,
  valor máximo por loja, bloquear cliente com recusa anterior, opção de só liberar para quem já comprou online.
- Cancelamento sem pagamento não pode abrir "estorno pendente".
- Cupom e fidelidade: contar só com `pago_em`.
- Sem taxa de gateway e sem nota automática antes do recebimento.

## Ordem sugerida
1. Coluna `pago_em` + backfill + leitores (sem mudar comportamento). 2. RPCs e testes. 3. Checkout e painel. 4. Ligar na `loja-teste`.

## Decisões do dono
Valor máximo? Só retirada no começo? Maquininha na entrega também?
