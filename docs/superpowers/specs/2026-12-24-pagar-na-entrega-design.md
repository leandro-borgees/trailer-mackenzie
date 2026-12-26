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
- `pedidos.recebimento_pendente boolean not null default false`, verdadeiro só no pedido a receber. Leitores de receita o excluem
  (sem backfill: antigos, balcão e integrações já ficam certos). A lista acima é o roteiro; cada item precisa de teste.
- NFC-e separa vale-refeição de vale-alimentação: "Ticket" sozinho não diz qual é (resolver na emissão fiscal).

## Riscos e freios
- Pedido falso ou não comparecimento: sem login obrigatório (há pedido sem conta): limite de 1 pedido em aberto sem pagar por celular + loja,
  valor máximo por loja, bloquear cliente com recusa anterior, opção de só liberar para quem já comprou online.
- Cancelamento sem pagamento não pode abrir "estorno pendente".
- Cupom e fidelidade: contar só com `pago_em`.
- Sem taxa de gateway e sem nota automática antes do recebimento.

## Ordem sugerida
1. Colunas `recebimento_pendente` e `pago_em` + leitores (sem mudar comportamento). 2. RPCs e testes. 3. Checkout e painel. 4. Ligar na `loja-teste`.

## Formas de pagamento (dono, 26/12)
- **Online:** Pix (copia e cola e QR code) e cartão de crédito. Já é o que existe.
- **Na entrega ou retirada:** dinheiro, débito, crédito, VR Alelo, VA Alelo, VR Pluxee, VA Pluxee, Ticket. Todos recebidos pela loja (maquininha dela), sem gateway.
- Cada opção com ícone: Pix, cartões e as bandeiras dos vales (logo oficial quando houver fonte segura; senão, ícone próprio com o nome).
- O `maquininha` do modelo acima vira um valor por forma: `dinheiro`, `debito_entrega`, `credito_entrega`, `vr_alelo`, `va_alelo`, `vr_pluxee`, `va_pluxee`, `ticket`.
- A loja escolhe quais aceita (proposta: lista em `loja_config`, todas desmarcadas por padrão).

## Decidido e construído (26/12)
- Aceite antes de preparar: opção de cada loja (`na_entrega_aceite`, padrão ligado).
- Implementado em `migrations-pendentes/2027-01-10_pagar_na_entrega.sql` (nomes finais: `na_entrega_formas`, `recebimento_pendente`, RPCs `pedido_confirmar_na_entrega` e `pedido_registrar_recebimento`); onde o modelo acima diverge, vale a migration.
