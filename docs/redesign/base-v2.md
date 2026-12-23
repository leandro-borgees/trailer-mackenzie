# Base visual (o que as telas devem usar)

Identidade **Azul meia-noite e vermelho pimenta** (23/12/2026). Substitui "Oliva e damasco". Sem modo escuro.

## Proporção

Branco domina (~70–75%), navy `#14213D` estrutura (~15–20%), vermelho `#FF3B30` destaca (~5–8%), creme `#F4EDDD` quase nada.

## Tokens (`src/app/tokens.css`, fonte única)

- Variáveis `--mv-*`; utilitários `bg-acao`, `bg-acao-suave`, `bg-navy`, `bg-coluna`, `bg-destaque`, `bg-destaque-solido`, `bg-creme`, `text-titulo`, `border-borda-forte`, `rounded-mv`, `shadow-(--mv-sombra)`.
- `#FF3B30` (`destaque`) só em linha, detalhe e gráfico: com texto branco não passa AA. Botão ou contador vermelho com texto branco usa `destaque-solido` (`#C62925`).
- Sucesso verde e alerta âmbar são semânticos. Cor da loja (cardápio do cliente) e cores de meios de pagamento não mudam.
- Não usar hex solto.

## Botões (`src/components/ui/shadcn/button.tsx`)

`default` navy (ação principal), `aceitar` vermelho sólido, `recusar` borda neutra com texto vermelho, `pronto` e `concluir`/`entregar` brancos com borda navy,
`despachar` navy, `destructive`. `default` tem imagem de fundo: trocar pela variante, não por `bg-*`.

## Shell do painel (`src/components/admin/mesaviva/app-shell.tsx`)

Lateral branca de 248px (68px recolhida) com a marca no topo, grupos Operação / Produto / Gestão; item ativo navy com barra vermelha.
Cabeçalho branco de 72px à direita da lateral: loja, chave aberta/fechada, "Ao vivo", data (telas largas), busca, assistente e conta.
Sem sino (não existe central de notificações). No celular, barra inferior + "Mais".

## Canais de venda

Todo lugar que cita um canal usa `OrigemBadge`, `ChannelLogo` ou `NomeCanal` (`mesaviva/origem-badge.tsx`).
Logos oficiais entram em `public/canais/` e são registradas em `LOGOS_ORIGEM` (`src/lib/integracoes/origens.ts`); nunca desenhar nem imitar uma marca.
**Pendente:** arquivos oficiais de iFood, 99Food, Keeta e WhatsApp. Busca de 23/12: WhatsApp tem pacote oficial em meta.com/brand/resources/whatsapp (exige aceitar os termos); não achei kit público de iFood, 99Food ou Keeta (pedir à assessoria de cada um ou usar arquivo enviado pelo dono). Até lá aparecem nome e um ponto na cor do canal. O pedido do site usa o símbolo da plataforma.

## Primitives

`src/components/admin/mesaviva/shared.tsx`: `PageHeader`, `Abas`, `Segmented`, `Panel`, `Indicadores`, `StatusBadge`, estados vazios.
`AdminPageLoading` (carregando); `confirmar-exclusao.tsx`; shadcn (diálogo, tabela, input). Marca: `src/components/ui/SimboloMesaViva.tsx`.

Logos, o que foi verificado em 23/12/2026 (nada foi baixado): a página de imprensa da 99 (99app.com/imprensa) oferece brand-99.zip e 99logos.zip, tamanho não informado (servidor respondeu 429), e pode trazer só a marca 99, não a 99Food; a sala de imprensa do iFood respondeu 403; o WhatsApp tem pacote no Meta Brand Resource Center, que exige aceitar termos; da Keeta não se achou kit oficial.

Atualização no mesmo dia: o dono autorizou o download; `99logos.zip` (5 KB, baixado pela página de imprensa) traz a marca 99 em SVG, registrada em `public/canais/99food.svg` para o canal 99Food. iFood, Keeta e WhatsApp seguem sem arquivo.

## Movimento (refinamento de 23/12/2026)

- Tempos e curvas em `tokens.css` (`--mv-dur-*`, `--mv-ease-*`); keyframes em `globals.css`. Sem biblioteca de animação.
- Toque: botão encolhe para 0,98. Modal aparece com fade e escala; no celular sobe de baixo; gaveta desliza da direita.
- Menu lateral anima só depois de um clique; a escolha fica no cookie `mv-menu` e o estado vive no `GestaoProvider`
  (o `AppShell` é remontado a cada tela).
- Quadro de pedidos: cartão que chega ou muda de etapa entra com animação; o que acabou de chegar ganha um anel vermelho.
  Quando falta largura, o quadro rola e a borda direita esmaece.
- Demonstrações do site param fora da tela, com a aba escondida e com movimento reduzido.
- `prefers-reduced-motion` zera animações e transições.

## Pendências

- iFood e WhatsApp: logos do Simple Icons (biblioteca de terceiros, não o site da marca), autorizados pelo dono em 23/12/2026. Keeta segue sem arquivo: ponto colorido e nome.
