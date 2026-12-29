# Relatório de limitações do TeiFood — migração da loja AÇAÍ (BigDim → TeiFood)

Recebido do dono em 29/12/2026, escrito durante a migração real do cardápio da loja AÇAÍ do BigDim pro TeiFood.
Texto original do relatório, para referência; o estado de cada item é acompanhado em CLAUDE.md (seção do mesmo nome/data).

1. **Duplicar produto (em correção)** — a opção existe; antes da correção, editar nome/preço da cópia nem sempre salvava e uma cópia veio truncada, com poucos grupos. Depois da correção de 29/12, funcionou com produto sem grupos; falta provar com produto com muitos grupos.
2. **Cupom com código** — não localizado no painel (procurado em Promoções); não foi possível criar cupom de R$ 108,00 com código BEMVINDO108.
3. **Copiar grupo de complementos de outro produto** — não existe; cada produto exige redigitar todos os grupos/opções (até 100+ opções por produto), tornando a migração lenta.
4. **Importação em lote** — não há importar cardápio, clientes em lote nem histórico de pedidos/vendas; 541 clientes do BigDim só podem ser cadastrados um a um.
5. **Frete por km sem tempo por faixa e sem região nomeada** — existe faixa por km, mas não tempo de entrega por faixa nem região/condomínio com nome e valor próprio.
6. **Pix como pagamento na entrega** — só existe Pix online com chave; não aparece entre as formas de pagamento na entrega.
7. **Cadastro de cliente sem campo de endereço** — só nome, celular, e-mail e observações.
8. **Sem limite de repetição por opção** — só mínimo/máximo do grupo inteiro, sem limite por opção individual.
9. **Salvar produto grande é lento e instável** — demora dezenas de segundos; sessão já caiu no meio do preenchimento sem rascunho recuperável.
10. **Aviso falso no campo de preço** — mensagem "Informe um preço maior que zero" já apareceu com preço válido preenchido; o cadastro salvou certo mesmo assim.
11. **Ordem de categorias, produtos e grupos (a confirmar)** — a testar se dá pra reordenar; categoria é criada digitando o nome no produto, sem tela de gerenciamento/ordenação aparente.
12. **Fotos só por upload de arquivo** — sem opção de URL/galeria externa.

Observações da migração: loja AÇAÍ aberta em 29/12/2026 (terça 10:00–23:59); 62 produtos cadastrados até o fechamento do relatório; Batata frita (3 produtos) cadastrada pausada, espelhando o BigDim.
