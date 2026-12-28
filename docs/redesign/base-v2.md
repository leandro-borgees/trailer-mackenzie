# Base visual (o que as telas devem usar)

Identidade **TeiFood: creme, café e mostarda** (27/12/2026), aprovada na landing e aplicada ao sistema todo. Substitui "Azul meia-noite e vermelho pimenta". Sem modo escuro.

## Paleta única, site e sistema (28/12/2026)

Vale sobre os valores citados abaixo. Fonte: `:root` de `src/app/tokens.css`; `.tema-cafe` guarda só o que é da landing.

| Uso | Valor |
|---|---|
| Fundo / card / coluna | `#FAF3E7` / `#FFFFFF` / `#F5EDDE` |
| Título / corpo / secundário | `#2B1A12` / `#664C3D` / `#7E6757` |
| Botão principal / hover | `#F2A007` / `#D98E06` |
| Item selecionado | `#FBEFD0` com texto `#4A2C1D` |
| Borda / rótulo | `#E7DAC6` / `#93600A` |

- Bege `#EFE2CF` e `#E6D4B8`: só faixas de destaque da landing (a segunda, numa seção só).
- Marrom é texto e detalhe, nunca fundo de área grande.

## Proporção

Fundo creme bem claro e cartões brancos dominam; café estrutura (botão principal, item ativo, títulos quase pretos); mostarda é marca e destaque; preto e branco quando precisar de contraste.

## Tokens (`src/app/tokens.css`, fonte única)

- Variáveis `--mv-*`; utilitários `bg-acao`, `bg-acao-suave`, `bg-navy` (hoje café; o nome ficou), `bg-coluna`, `bg-mostarda`, `bg-destaque`, `bg-creme`, `text-titulo`, `border-borda-forte`, `rounded-mv`, `shadow-(--mv-sombra)`.
- Mostarda NUNCA com texto branco: sempre `text-navy` ou `text-titulo`. Mostarda também não serve como cor de texto sobre fundo claro.
- Situações: sucesso verde, alerta laranja (com ícone), erro vermelho, entrega/informação petróleo. Mostarda é marca, não aviso.
- Cor da loja (cardápio do cliente) e cores de meios de pagamento não mudam. Não usar hex solto.

## Letra e marca

- Poppins (`--font-marca`): h1/h2/h3, botões e marca. Plus Jakarta Sans: texto, tabelas, valores (tem número alinhado).
- Logo: `LogoTeiFood` / `SimboloTeiFood` (`src/components/ui/MarcaTeiFood.tsx`).

## Botões (`src/components/ui/shadcn/button.tsx`)

`default` café (ação principal), `aceitar` mostarda com texto café, `recusar` borda neutra com texto vermelho, `pronto` e `concluir`/`entregar` brancos com borda café,
`despachar` café, `destructive`. `default` tem imagem de fundo: trocar pela variante, não por `bg-*`.

## Shell do painel (`src/components/admin/mesaviva/app-shell.tsx`)

Lateral branca de 248px (68px recolhida) com a marca no topo, grupos Operação / Produto / Gestão; item ativo café com barra mostarda.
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
- App no celular (27/12): abertura só no app instalado (`Abertura`); menu inferior com recorte curvo e botão redondo que desliza (`MenuCurvo`);
  a foto do item voa até o carrinho (`voarParaCarrinho`, nunca bolinha); a foto do cartão cresce até a da folha (`comFotoCompartilhada`);
  deslize entre telas pelos tipos `mv-frente`/`mv-tras` (todo link novo do cliente deve dar o tipo); carregamento com o símbolo pulando
  (`EsqueletoLoja`); acompanhamento com cena animada e etapas que enchem (`CenaDoPedido`). Referências do dono: vídeos do TikTok de 27/12.

## Pendências

- iFood e WhatsApp: logos do Simple Icons (biblioteca de terceiros, não o site da marca), autorizados pelo dono em 23/12/2026. Keeta segue sem arquivo: ponto colorido e nome.

- Cardápio no celular: capa com foto no topo, categorias em pílula com foto e fundo que desliza, cartões que entram com a rolagem, item sozinho em cartão largo.
- Folhas do cliente: usar `components/app/Folha.tsx` (entra e sai animada). Abas: `useIndicador` + classes `mv-ind`.
- Carregando: `Esqueleto` / `mv-brilho`. Botão enviando: `aria-busy`. Não repetir nome de `@keyframes`.
- Menu do celular (vale sobre o descrito antes): barra escura flutuante e reta, só ícones, bolinha mostarda que desliza por dentro dela. O dono recusou recorte na barra e aba levantada.

## 28/12/2026 (vale sobre o que está acima)

Creme #FFF8EC, tinta #2B1A12, mostarda #F2A007, linha #F0DFC6. No painel, a barra inferior do celular tem ícone e nome; o cardápio do cliente segue só com ícones.
