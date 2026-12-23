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
| Desempenho | `desempenho` | B | pedidos pagos de 90 dias | pronta |
| Ocorrências | `pedidos/ocorrencias` | B | pedidos, disputas, pendências de estoque | pronta, sem falhas de integração |
| Histórico | `pedidos/historico` | A | + modalidade, ocorrência e busca por item | pronto |
| Produção | `producao` | B | pedidos ativos, horários gravados | pronta, sem estações |
| Entregas | `entregas` | B | idem, taxa de entrega | pronta, sem mapa e sem margem por região (fica em Ajustes > Frete) |
| Balcão | `pedidos?modo=balcao` | A | Modo Balcão existente | pronto |
| Disponibilidade | `cardapio/disponibilidade` | B | produtos, estoque, fichas | pronta |
| Estoque, Canais, Campanhas | rotas antigas | A | sem mudança de regra | promovidas |
| Fichas e custos | `fichas` | B | fichas técnicas, custos de Promoções, vendas | pronta, sem rendimento de receita |
| Compras: reposição | `compras?aba=reposicao` | B | movimentações de 15 dias | pronta |
| Compras e fornecedores | `compras` | C | tabelas novas | **aguarda a migration** |
| Contas e despesas | `financas/contas` | C | tabela nova | **aguarda a migration** |
| Resultado e caixa | `financas/resultado` | B/C | vendas, custo gravado na venda, lançamentos | resultado pronto; despesas e caixa aguardam a migration |
| Relatórios: Produtos (ABC), Operação, Estoque | `relatorios/...` | B | pedidos e movimentações | prontos |
| Segmentos e perfil | `clientes/segmentos` | B | clientes e pedidos | pronto; perfil detalhado só de cliente do site |
| Saúde dos canais | `integracoes/saude` | B | conexões e pedidos de 30 dias | pronta, sem taxas por canal |

## Banco

`supabase/migrations-pendentes/2026-12-30_compras_lancamentos.sql` (rollback ao lado), **não aplicada**: a confirmação pedida
pela ferramenta do Supabase expirou sem resposta. Testada em Postgres 17 descartável (`supabase/tests/compras/rodar.mjs`,
33 casos: recebimento simultâneo e repetido, conversão kg/g, outra loja, permissões, rollback). Depois de aplicar, mover os
dois arquivos para `migrations-aplicadas/`, ajustar os caminhos do teste e atualizar `schema-ifood-condominio.sql`.

## Verificação

- `tsc`, `eslint src`, `vitest` (461 testes) e `next build`: ok; CI do GitHub: ok.
- Demonstração (dados fictícios): 28 rotas em `loja-teste` e `loja-vazia` respondem sem erro; sem estouro de largura nas
  telas medidas em 390, 768 e 1024 px; capturas em 1440 px de parte das telas.

## Não feito ou não testado

- Nada foi testado com login e dados reais, nem gravação pelas telas novas.
- 1920 px não foi conferido.
- A Visão geral não mudou: períodos, canal, conta e comparação ficaram em Desempenho.
- Sem abas de Entregas, Clientes e Financeiro dentro de Relatórios (essas visões ficam nas próprias áreas).
- CSV só em Histórico, Relatórios, Operação e Consumo.
