---
name: mesaviva-frontend-premium
description: Use ao criar ou mudar tela, componente ou animação do MesaViva (painel, site de venda, cardápio do cliente).
---

# Front-end do MesaViva

Fontes da verdade: `docs/redesign/base-v2.md` (cores, botões, movimento) e `docs/redesign/base-painel.md` (casca e componentes).
Cores antigas (bordô, laranja, oliva) são histórico.

## Antes de entregar

- Cor só por token (`src/app/tokens.css`); nada de hex solto. Cor da loja no cardápio do cliente não muda.
- Letra mínima 12 px no painel. Número em `tabular-nums`. Alvo de toque de 44 px no celular.
- Só dado real; sem número inventado nem valor interpolado.
- Botão: `components/ui/shadcn/button.tsx`. Modal, gaveta e menu: `dialog.tsx` e `dropdown-menu.tsx` (já animam).
  Gaveta lateral leva `mv-gaveta`; modal preso no topo leva `mv-do-topo`.
- Não embrulhar `DialogContent`/`DropdownMenuContent` num `div`: a animação de saída para de acontecer.
- Nada de relógio de 1 s redesenhando tela inteira: isole num componente (ex.: `Contagem`).
- Gráfico com dado ao vivo não anima; `ResponsiveContainer` com `debounce`.
- Testar em 1440, 1280, 1024 e 390, sem rolagem lateral da página.
- Demonstração: preview `mesaviva-demo` (porta 3100). Se o CSS parecer velho, parar o preview e apagar `.next-demo`.

## Nunca sem o dono pedir

Publicar (`git push`), criar pedido ou cobrança em loja real, gravar no repositório (público) documentação da 99.
