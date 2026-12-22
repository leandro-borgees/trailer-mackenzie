# Ambiente de demonstração

Dados 100% fictícios, sem Supabase nem gateway. Não edita o `.env.local` (o script zera as variáveis só no processo).

- Subir: `preview_start` com `mesaviva-demo` (`.claude/launch.json`) ou `node scripts/demo.mjs`.
- URL: **http://localhost:3100** (porta: `MV_DEMO_PORTA`). Build separado em `.next-demo`.
- Atenção: um `next dev` em **localhost:3000** usa o `.env.local`, ou seja, o banco de PRODUÇÃO. Não clicar em gravar lá.
- Produção não é afetada: `modoDemo` (`src/lib/mock/demo/modo.ts`) é sempre falso em produção.

## Cenários

| Cenário | URL |
|---|---|
| Loja completa | `/l/loja-teste/gestao` |
| Loja vazia, fechada, sem pagamento | `/l/loja-vazia/gestao`, `/l/loja-vazia/cardapio` |
| Quadro e histórico | `/l/loja-teste/gestao/pedidos`, `.../pedidos/historico` |
| Finanças | `.../gestao/financas`, `?aba=transacoes`, `?aba=conciliacao` |
| Cliente | `/l/loja-teste/cardapio`, `/produto/burger-classico`, `/pagamento`, `/pedido`, `/perfil` |
| Acompanhamento | `/pedido/c9778448` (saiu, com mapa), `/pedido/a9999999` (aguardando Pix) |
| Links externos | `/pagar/demo`, `/pagar/demo-pago`, `/pagar/demo-cancelado`, `/entregar/demo` |
| Acesso | `/login?loja=loja-teste`, `/mesaviva/entrar`, `/mesaviva/convite` |
| Super admin | `/super-admin`, `/super-admin/nova`, `/super-admin/saude` |

## Limites

- Ações de gravação não persistem (o quadro de pedidos muda só na tela); as que chamam rota do servidor falham e mostram erro
  (ex.: link do entregador em "Em entrega").
- Pix: código falso, sem imagem de QR. `/pagar` não carrega o formulário de cartão. `/mesaviva/convite` sem token mostra convite inválido.
- Fixtures em `src/lib/mock/demo/`; os demais mocks em `src/lib/mock/`.
