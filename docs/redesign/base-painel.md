# Base do painel: como usar nas telas

> Cores, menu e logos de canal: ver `base-v2.md` (identidade atual, 23/12/2026), que vale sobre o que este arquivo disser.

A casca e os componentes já estão prontos. Cada tela só precisa usá-los.

## O que a casca (`AppShell`) já faz
- Menu lateral em três grupos, Operação, Produto e Gestão (`mesaviva/nav.ts`); no celular, barra Visão geral/Pedidos/Cardápio/Mais.
- Chave abrir/fechar a loja, faixa "Loja fechada", aviso de pagamento, busca e Assistente no topo de toda tela. O estado vem do layout (`useGestao()` em `gestao-context.tsx`): **não** passar `aberto`/`onToggleAberto` nem criar outra chave ou faixa na tela.
- Abas da área (Fila/Histórico, Produtos/Estoque, Lista/Campanhas; Ajustes em sub-menu lateral no computador). **Tirar da tela os botões/links que repetem essas abas** (ex.: "Histórico" em Pedidos).
- Margens, largura máxima (cerca de 1200 px) e folga no fim (barra do celular e chat do iFood). Não somar `p-8`, `pb-28` nem `max-w` na tela.

## Componentes (`mesaviva/shared.tsx`)
| Componente | Uso |
|---|---|
| `PageHeader title action description?` | Uma linha: título e a única ação principal. Sem sobretítulo; descrição só se ajudar. |
| `Indicadores itens={[{rotulo, valor, detalhe?, situacao?, ativo?, onClick?}]}` | No máximo 3 números antes da lista; substitui fileiras de `KpiCard`. |
| `Abas itens valor onChange` | Abas dentro da tela. a aba ativa usa azul meia-noite. |
| `Segmented` | Filtro curto de escolha única. |
| `SeletorCanal` (`mesaviva/seletor-canal.tsx`) | Escolha de canal ou origem com a marca ao lado; não usar `<select>` para canal. |
| `Panel`, `PanelHeader`, `KpiCard situacao?` | Blocos. Sem cartão dentro de cartão. |
| `StatusBadge status` | Selo com a cor da situação. |
| `SearchBox`, `EmptyState`, `ErrorState`, `Esqueleto` | Busca, vazio, erro, carregando. |
| `ConfirmarExclusao` | Apagar sem volta. |

## Cor acompanha a situação
`Situacao` = `pendente | preparo | pronto | entrega | erro | concluido`. Para número ou texto, `COR_SITUACAO[s]`; para selo, `FUNDO_SITUACAO[s]` (ou as classes `text-sit-*`, `bg-sit-*-suave`). Sempre com rótulo ao lado. Número sem situação fica preto.

## Cores e botões
- Cobalto (`Button` padrão): só a ação principal, uma por tela. O resto `variant="outline"` ou `ghost`.
- Seleção e item ativo: preto (`bg-admin-foreground text-admin-card`) ou cinza (`bg-admin-muted`), não azul.
- Lilás (`bg-lilas text-lilas-texto`): raro (marca, selo "Novo").
- Sem hex na tela (há laranja `#c2410c` antigo em Pedidos para trocar) e sem títulos em caixa alta.

## Formulários, tabelas e diálogos
- `Input`, `Textarea`, `Label`, `Button` de `ui/shadcn` já têm altura de toque no celular.
- `Dialog`: janela no computador, folha inferior no celular. Já rola sozinho (máx. 92% da altura); painel lateral de altura cheia usa `max-h-none`.
- `Table`: no celular, trocar por cartões (`hidden md:block` na tabela e lista `md:hidden`).
- Ações da linha em `DropdownMenu` ("⋯"), longe da chave; destrutiva nunca encostada na frequente.

## Assistente
Abre pelo botão do topo (evento `EVENTO_ABRIR_ASSISTENTE`); não há mais botão flutuante.
