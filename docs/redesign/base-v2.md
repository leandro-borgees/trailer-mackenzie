# Base visual v2 (o que as telas devem usar)

## Tokens (`src/app/tokens.css`)

- Variáveis `--mv-*`; utilitários `bg-acao`, `text-acao`, `bg-acao-suave`, `bg-navy`, `bg-coluna`, `rounded-mv`, `shadow-(--mv-sombra)`.
- Degradês: `bg-mv-topo`, `bg-mv-lateral`, `bg-mv-ativo`, `bg-mv-primario`. Fundo escuro: classe `mv-navy` (foco branco).
- Texto secundário é `#576675` (o `#637181` do prompt não passa AA sobre `#E9EDF0`).
- Não usar hex de marca solto, nem lilás ou bordô (exceto a cor escolhida pela loja no cardápio).

## Botões (`src/components/ui/shadcn/button.tsx`)

`default` (primário navy), `outline`, `ghost`, `destructive` e, por função, `aceitar`, `recusar`, `pronto`, `despachar`, `entregar`,
`concluir`. `default` tem imagem de fundo: trocar a cor pela variante, não por `bg-*`.

Pendente na tela de Pedidos: o quadro ainda usa `default` nos botões dos cartões; aplicar as variantes por função.

## Shell do painel (`src/components/admin/mesaviva/app-shell.tsx`)

Header navy de 72px (marca, loja, loja aberta, "Ao vivo" só com realtime inscrito, busca, assistente, conta), sidebar de 218px
(recolhe para 68px) com 8 entradas, barra inferior no celular com "Mais". `AbasArea` para abas de área. Sem sino.

## Primitives

`src/components/admin/mesaviva/shared.tsx`: `PageHeader`, `Abas`, `Segmented`, `Panel`, `Indicadores`, `StatusBadge`, estados vazios.
`AdminPageLoading` (carregando); `confirmar-exclusao.tsx`; shadcn (diálogo, tabela, input). Marca: `src/components/ui/SimboloMesaViva.tsx`.
