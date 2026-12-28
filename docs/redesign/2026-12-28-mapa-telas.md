# Redesenho pelos mockups de 28/12/2026: mapa, tokens e lotes

Base: `teifood-redesenho-telas.zip` (59 telas). O zip e as fotos dele NÃO entram no repositório (licença não confirmada).
`G` = `/l/[loja]/gestao`, `L` = `/l/[loja]`.

## 1. Mockup → tela real

| # | Mockup | Tela real | Lote | Observação |
|---|---|---|---|---|
| 01 | Login | `/mesaviva/entrar` → `/entrar` | P0 | sem código por WhatsApp nem cadastro (não existem) |
| 02 | Esqueci a senha | `/mesaviva/esqueci-senha` | P2 | |
| 03 | Cadastro da loja | `/mesaviva/assinar/conta` | fora | assinatura desativada |
| 04 | Assinar plano | `/mesaviva/assinar` | fora | desativada; preços não definidos |
| 05 | Painel do dia | `G` | P0 | |
| 06 | Busca Ctrl+K | `Busca` no `app-shell` | P0 | |
| 07 | Assistente | `Assistente.tsx` (painel flutuante) | P2 | |
| 08 | Avisos | `Sexta.tsx` (cabeçalho) | P2 | |
| 09 | Minha conta | não existe | — | decisão do dono |
| 10 | Menu | `nav.ts` + lateral + "Mais" | P0 | |
| 11 | Fila de pedidos | `G/pedidos` | P0 | |
| 12 | Histórico | `G/pedidos/historico` | P2 | |
| 13 | Ocorrências | `G/pedidos/ocorrencias` | P2 | |
| 14 | Entregas | `G/entregas` | P2 | |
| 15 | Mapa de entregas | dentro de `G/entregas` | P2 | |
| 16 | Produção | `G/producao` | P2 | |
| 17 | Caixa (venda) | `G/caixa` | P1 | |
| 18 | Fechamento de caixa | diálogo em `G/caixa` | P2 | |
| 19 | Fiado | aba em `G/caixa` | P2 | |
| 20 | Cardápio (gestão) | `G/cardapio` | P1 | |
| 21 | Editar produto | diálogo em `G/cardapio` | P2 | manter |
| 22 | Disponibilidade | `G/cardapio/disponibilidade` | P1 | |
| 23 | Estoque | `G/estoque` | P1 | |
| 24 | Fichas e custos | `G/fichas` | P2 | |
| 25 | Calculadora | `G/fichas/calculadora` | P2 | |
| 26 | Compras | `G/compras` | P1 | |
| 27 | Reposição | aba em `G/compras` | P2 | |
| 28 | Fornecedores | aba em `G/compras` | P2 | |
| 29 | Finanças | `G/financas` | P1 | |
| 30 | Contas | `G/financas/contas` | P2 | |
| 31 | Resultado | `G/financas/resultado` | P2 | |
| 32 | Relatórios | `G/relatorios/*` | P1 | |
| 33 | Clientes | `G/clientes` | P2 | manter a tabela |
| 34 | Segmentos | `G/clientes/segmentos` | P1 | |
| 35 | Promoções | `G/promocoes` | P1 | |
| 36 | Nova promoção | diálogo em `G/promocoes` | P1 | manter |
| 37 | Anúncios | `G/anuncios` | P1 | só `loja-teste` |
| 38 | Criar anúncio | passos em `G/anuncios` | P1 | só `loja-teste` |
| 39 | Criar post | `G/marketing/conteudo` | P1 | |
| 40 | Sorteios | `G/marketing/sorteios` | P1 | |
| 41 | Avaliações | `G/marketing/avaliacoes` | P1 | |
| 42 | Fidelidade | `G/marketing/fidelidade` | P1 | |
| 43 | Canais de venda | `G/integracoes` e `/saude` | P2 | |
| 44 | Vínculos | `G/integracoes/vinculos` | P0 | |
| 45 | Ajustes | `G/loja` | P2 | |
| 46 | Entrega | seção de `G/loja` | P2 | |
| 47 | Aparência | seção de `G/loja` | P2 | |
| 48 | Frete e margem | `G/loja/frete` | P2 | |
| 49 | Pagamentos | `G/pagamentos` | P0 | |
| 50 | Impressão | `G/impressao` | P2 | |
| 51 | Fiscal | `G/fiscal` | P2 | |
| 52 | Cardápio do cliente | `L/cardapio` | P1 | tela-assinatura |
| 53 | Produto | `L/produto/[id]` | P2 | |
| 54 | Carrinho e pagamento | `L/pagamento` | P2 | |
| 55 | Meus pedidos | `L/pedido` | P2 | |
| 56 | Perfil | `L/perfil` | P2 | |
| 57 | Acompanhar pedido | `L/pedido/[id]`, `/acompanhar/[token]` | P2 | manter 2 colunas |
| 58 | Entregador | `/entregar/[token]` | P2 | |
| 59 | Não encontrada | `G/[...resto]`, `G/not-found` | P0 | |

## 2. Onde moram tokens e componentes

- Tokens: `src/app/tokens.css` (fonte única). Os valores mudam; os nomes `--mv-*` ficam.
- `--mv-acao` continua escuro: vários botões usam texto branco sobre ele. A mostarda é a variante `aceitar` do botão, só na ação principal.
- Componentes: `components/ui/shadcn/*` e `components/admin/mesaviva/shared.tsx`. Sem sistema paralelo.
- A landing usa os mesmos tokens: qualquer troca de cor aparece nela.

## 3. Lotes

- **P0-A** (sem decisão pendente): 44, 59, Ctrl+K, 49, `/entrar`.
- **P0-B:** cores dos mockups, 10 (menu e barra com nomes), 05, 11.
- **P1:** regra anti-linguiça em listas e formulários, teto de largura, relatórios, marketing, disponibilidade, caixa, cardápio do cliente.
- **P2:** o restante.

## Conflitos (mockup × sistema), decisão do dono

1. **Aceite:** o mockup tem "Esperando aceite" e "Aceitar pedido". Aqui o pedido pago entra direto em preparo; aceite só existe
   no pagar na entrega e na 99Food manual. Proposta: abrir em Novos quando houver pedido nele, senão em Em preparo.
2. **Abrir/fechar loja:** o briefing manda para Ajustes. Proposta: manter a chave no cabeçalho e pedir confirmação ao fechar.
3. **Minha conta com plano e equipe:** não existe no sistema. Fica fora até existir.
4. **Barra do celular com nomes:** contraria a regra anterior (só ícones). Vale o pedido novo, só no painel; o cardápio do cliente não muda.
5. **Números do painel sem dado:** "entregador chega em 4 min" não existe; só entra o que o banco tem.
