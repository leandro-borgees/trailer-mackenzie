# Venda de balcão nos totais (proposta, nada implementado)

## Como está hoje
- **Já contam o balcão:** Relatórios, Resultado e caixa, e Financeiro > Resumo por canal (canal "balcao").
- **Não conta:** Financeiro > Receita. Ela lê `transacoes`, que só recebe pedido do site (`cliente_id` e gateway).

## Proposta
Não gravar balcão em `transacoes`: a tabela alimenta taxa, repasse, estorno e conciliação de gateway, que o balcão não tem.
Na tela Receita, um cartão separado "Balcão" lido de `caixa_movimentos` (tipos venda, estorno e recebimento_fiado), por forma
de pagamento e pelo período, e um total "Site + balcão". Dinheiro, e não pedido: fiado só entra quando é recebido e
"paga na entrega" só depois de "Receber".

## Decidir antes
1. A Receita passa a ser por recebimento (proposta) ou por venda? Relatórios é por venda; os dois números vão diferir
   pelo fiado em aberto e pelo que falta receber na entrega. A tela precisa dizer isso.
2. Taxa da maquininha: fica fora (o sistema não sabe) ou a loja informa um percentual por forma?

## Junto
O desconto dado no caixa (`origem_dados.desconto`) ainda não entra no "desconto dado" de Relatórios nem do Resumo por canal
(o total já vem líquido; só o indicador fica menor).
