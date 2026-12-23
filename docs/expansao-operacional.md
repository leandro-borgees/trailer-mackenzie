# Expansão operacional (23/12/2026)

Publicada no commit `b30f28b` (CI verde, deploy da Vercel ok).

## Menu

Antes: 8 áreas (Início, Pedidos, Cardápio, Promoções, Clientes, Dinheiro, Relatórios, Ajustes).

Agora, em 6 grupos recolhíveis:

- **Geral:** Visão geral, Desempenho
- **Operação:** Pedidos, Produção, Entregas, Balcão
- **Catálogo e insumos:** Cardápio, Estoque, Fichas e custos, Compras
- **Gestão:** Financeiro, Relatórios
- **Crescimento:** Clientes, Promoções, Campanhas, Canais de venda
- **Administração:** Ajustes

Nenhuma rota antiga mudou.

## Telas

A = rota existente promovida; B = visão nova sobre dados existentes; C = precisa de dado novo.

| Tela | Rota (`/gestao/...`) | Tipo | Fonte | Estado |
|---|---|---|---|---|
| Desempenho (dentro da Visão geral) | `gestao` | B | pedidos pagos de 90 dias | pronta |
| Ocorrências | `pedidos/ocorrencias` | B | pedidos, disputas, pendências de estoque | pronta, sem falhas de integração |
| Histórico | `pedidos/historico` | A | + modalidade, ocorrência e busca por item | pronto |
| Produção | `producao` | B | pedidos ativos, horários gravados | pronta, sem estações |
| Entregas | `entregas` | B | idem, taxa de entrega | pronta, sem mapa e sem margem por região (fica em Ajustes > Frete) |
| Balcão | `pedidos?modo=balcao` | A | Modo Balcão existente | pronto |
| Disponibilidade | `cardapio/disponibilidade` | B | produtos, estoque, fichas | pronta |
| Estoque, Canais, Campanhas | rotas antigas | A | sem mudança de regra | promovidas |
| Fichas e custos | `fichas` | B | fichas técnicas, custos de Promoções, vendas | pronta, sem rendimento de receita |
| Compras: reposição | `compras?aba=reposicao` | B | movimentações de 15 dias | pronta |
| Compras e fornecedores | `compras` | C | tabelas novas | pronta |
| Contas e despesas | `financas/contas` | C | tabela nova | pronta |
| Resultado e caixa | `financas/resultado` | B/C | vendas, custo gravado na venda, lançamentos | pronta |
| Relatórios: Produtos (ABC), Operação, Estoque | `relatorios/...` | B | pedidos e movimentações | prontos |
| Segmentos e perfil | `clientes/segmentos` | B | clientes e pedidos | pronto; perfil detalhado só de cliente do site |
| Saúde dos canais | `integracoes/saude` | B | conexões e pedidos de 30 dias | pronta, sem taxas por canal |

## Banco

`supabase/migrations-aplicadas/2026-12-30_compras_lancamentos.sql` (rollback ao lado), **aplicada em produção em 23/12**.
Antes: 33 casos em Postgres 17 descartável (`supabase/tests/compras/rodar.mjs`). Depois: permissões conferidas (anônimo sem
acesso) e um recebimento de compra na `loja-teste` dentro de transação desfeita (2 kg = 2000 g uma vez, 1 movimento, 1 conta).

## Verificação

- `tsc`, `eslint src`, `vitest` (461 testes) e `next build`: ok; CI do GitHub: ok.
- Demonstração (dados fictícios): 28 rotas em `loja-teste` e `loja-vazia` respondem sem erro; sem estouro de largura nas
  telas medidas em 390, 768 e 1024 px; capturas em 1440 px de parte das telas.

## Complemento (23/12)

- Períodos, canal, conta e comparação agora ficam na Visão geral (`/desempenho` redireciona).
- Relatórios ganhou Entregas, Clientes e Financeiro.
- CSV nas telas novas de lista e relatório.

## Não feito ou não testado

- Nada foi testado pelas telas com login e dados reais.
- 1920 px não foi conferido.
- Não há estações de cozinha, mapa de entregas nem rendimento de receita.
