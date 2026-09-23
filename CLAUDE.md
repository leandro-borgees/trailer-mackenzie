# Trailler — Vila Mackenzie

Plataforma de pedidos multi-tenant (SaaS). Cada loja é um tenant isolado por
`loja_id`, acessível em `/l/[lojaSlug]/*`. Primeira loja: food truck do
Vila Mackenzie (`trailer-do-erivan`), retirada presencial, sem entrega.
O dono do food truck é outra pessoa (não o dono do projeto).

## Stack

Next.js 16 (App Router) + TypeScript + Tailwind v4 · Supabase (Postgres + Auth)
· gateway por loja: Mercado Pago ou PagBank (`loja_config.gateway_pagamento_ativo`,
código em `src/lib/pagamento`) · produção: Vercel, `https://trailer-mackenzie.vercel.app`
(deploy a cada push no `master`).

## Multi-tenant

- `lojas` é a raiz; `loja_id` está em produtos, pedidos, loja_config, etc.
- Admin de loja: `loja_admins`; super-admin: `perfis.is_super_admin` (painel `/super-admin`).
- NUNCA proteger dado só com `auth.role() = 'authenticated'` — sempre
  `is_admin_da_loja(loja_id)` ou `is_super_admin()`.
- RPCs revalidam `loja_id` no servidor; não confiar em `loja_id` vindo do client.
- Branding por loja: `lojas.cor_primaria` (`src/lib/loja/cores.ts`).

## Banco (Supabase `Trailer Vila Mackenzie`, ref `ggixuniprvuulopbdtgs`)

Fonte de verdade = migrations do Supabase. `schema-ifood-condominio.sql` é um
snapshot ATUAL do schema (atualizar junto a cada migration).
Tabelas: lojas, loja_admins, loja_config (inclui `tempo_preparo_minutos`),
configuracoes_pagamento_secretas, perfis, perfis_mercadopago_clientes, produtos,
produto_tamanhos, pedidos (inclui `pronto_estimado_em`), pedido_itens,
push_subscriptions, clientes_loja, transacoes, campanhas. RLS em todas.
`clientes_loja` e `transacoes` são mantidas por trigger em `pedidos` (app só lê).
RPCs: criar_pedido, atualizar_status_pedido (calcula previsão ao entrar em
preparo), confirmar_pagamento_pedido (só webhook), buscar_email_login,
criar_loja, atualizar_branding_loja.
Projeto pode estar pausado (limite do plano free) — reativar antes de
investigar como bug.
**A loja de produção já tem produtos reais e gateway em PRODUÇÃO configurado:
nunca criar pedido/cobrança de teste sem autorização explícita.**

## Fluxo do pedido

Status: `aguardando_pagamento` → `recebido` → `em_preparo` → `finalizado`
("Pronto para retirada" pro cliente) ou `cancelado`. Pedido só aparece pro
admin depois de pago. Navegar/montar carrinho é livre; login só antes do pagamento.

## Pagamento (Mercado Pago, validado em produção com Pix)

- Pix: botão próprio na tela (sem Brick, sem pedir e-mail); cartão: Brick do MP.
  O pagador é o e-mail da conta logada.
- API `/v1/orders` REJEITA `notification_url` no corpo. O webhook é só pelo
  painel do MP (evento Orders): `/api/webhooks/mercadopago/<loja_id>`.
- QR vem em `transactions.payments[0].payment_method.qr_code(_base64)`; erros
  vêm em `errors[]`. O e-mail com o código Pix é enviado pelo próprio MP.
- Falha de cobrança: ver log da Vercel (`falha ao criar cobrança`).
- Testado em produção: só Pix (MP). Cartão (MP) e PagBank ainda não.

## Cadastro / login

Nome, sobrenome, e-mail, celular, senha — SEM CPF (decisão explícita, não
reverter sem confirmar). Login: e-mail OU celular + senha (Supabase Auth).

## Front

- Cliente (`/l/[slug]/cardapio|produto|pagamento|pedido|perfil`): Baloo 2 +
  Nunito, laranja `#F2811E`, fundo `#FAF8F6`. Não mexer sem pedido.
- Admin (`/l/[slug]/gestao/*`): visual "MesaViva" (do Lovable), escopado em
  `.admin-theme` no `globals.css`, componentes em `src/components/admin/mesaviva`
  e `src/components/ui/shadcn`. 8 telas, todas com dado real.
- Padrão de dados: leitura server-side em `src/lib/data/x.ts` (sem "use
  client"); escrita client-side em arquivo separado com "use client". Nunca
  misturar os dois no mesmo módulo (quebra o build por `next/headers`).
- Protótipos HTML estáticos na raiz (1-capa … 10-admin-cardapio) são só referência.

## Pendências

- Ao mexer com Mercado Pago/PagBank/WhatsApp: checar a doc atual, não inventar endpoints.
- Testar PagBank em produção (em breve).
- Impedir o e-mail do MP com o código Pix ao pagador (sem solução documentada ainda).
- Por último: testar cartão de crédito (MP) em produção.
- Toggle "leaked password protection" do Supabase Auth: só no painel (baixa prioridade).
- WhatsApp "pedido pronto": em stand-by, fica pra uma versão futura (provedor não
  escolhido: Meta Cloud API vs Twilio/Z-API; NÃO supor sem perguntar).

## Projeto irmão (não confundir)

"Spa O Ametista Beauty" (site + agendamento) — outro projeto, identidade diferente.
