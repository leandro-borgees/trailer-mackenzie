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

## Complemento 2 (23/12)

- Relatórios > Margem (canal, produto, região) pelo custo gravado na venda; sem custo aparece "custo não informado".
- Produtos: recortes por categoria, tamanho e adicional. Fichas: rendimento com o estoque atual.
- Visão geral: alertas de integração e de repasse. Ocorrências: falhas de integração e quem cancelou.
- Clientes: intervalo entre pedidos e grupos por mês de entrada. Operação: atrasos por dia.
- Saúde dos canais: taxas por canal e repasses por origem.
- Conferido na demonstração em 390 e 1920 px (inclusive com nomes longos trocados na tela): cardápio, produto, pagamento,
  pedido, perfil, painel, super-admin, site de vendas, login e assinatura, sem estouro de largura.

## Permissões por tela

Não há papéis de equipe: quem é administrador da loja vê o painel inteiro dela.

| Área | Quem acessa | Onde é cobrado |
|---|---|---|
| Cardápio do cliente (`/l/loja/cardapio`, `produto`) | qualquer pessoa | RLS só expõe o que é público |
| Pagamento, pedido, perfil | cliente logado, só o que é dele | RLS e rotas de API |
| Painel (`/l/loja/gestao/*`, todas as telas, novas inclusive) | administrador daquela loja ou super admin | layout do painel (`requireAdminDaLoja`) e RLS `is_admin_da_loja` |
| Fornecedores e lançamentos | administrador da loja: ler, criar, alterar (sem apagar) | RLS |
| Compras | administrador da loja: ler; gravar só pelas funções `compra_*` | RLS e funções que conferem a loja |
| `/super-admin` | super admin | `requireSuperAdmin` |

## Complemento 3 (23/12)

- Estações da cozinha (Produção): cada produto recebe uma estação; dá para filtrar a fila. Coluna `produtos.estacao`.
- Mapa em Entregas: loja, endereços pendentes e posição do entregador quando o rastreio está ligado.
- Rendimento da receita na ficha técnica: quantidades da receita inteira, baixa por unidade. Coluna `produtos.receita_rende`.
- Margem desconta taxas informadas e o custo real da entrega além do frete cobrado.
- Ocorrências separa recusados pela loja dos cancelados pelo cliente ou canal.
- Conferido no ar, logado, na `loja-teste`: telas do painel abrem sem erro; estação gravou e filtrou; ficha gravou 250 g
  para 1000 g com rendimento 4 (dados de teste apagados depois). Mapa conferido na demonstração.

## Não feito ou não testado

- Mapa com entregador real na rua e compras/repasses feitos pela tela não foram testados.
- Os dados de margem da `loja-teste` não têm custo cadastrado, então a margem com taxas só foi testada por teste automático.
