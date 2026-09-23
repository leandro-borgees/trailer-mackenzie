# Trailler — Vila Mackenzie

Plataforma de pedidos multi-tenant (SaaS). Cada loja é um tenant isolado,
identificado por `loja_id`, acessível em `/l/[lojaSlug]/*`. A primeira loja
é o food truck do Vila Mackenzie ("trailer-do-erivan"), mas a base do app
já suporta múltiplas lojas cadastradas por um super-admin.

Não confundir com a fase inicial do projeto (ver git log anterior a
`2b62580`): a aplicação nasceu single-tenant (um único food truck) e foi
convertida pra fundação multi-tenant em 21/09/2026. Descrições de negócio
abaixo (condomínio, food truck do Erivan) valem pra primeira loja, não pra
plataforma como um todo.

## Contexto do negócio (primeira loja: food truck do Vila Mackenzie)

- Food truck já existe e é administrado por outra pessoa (não é o dono do projeto).
- Dono do food truck demonstrou interesse no projeto.
- Retirada é só presencial no local, sem entrega em apartamento.
- Condomínio tem ~1.200 moradores, nem todos compram.
- Faixa de preço de assinatura considerada: R$ 80–150/mês (referência de mercado
  pesquisada, não é preço fechado).

## Arquitetura multi-tenant

- Tabela `lojas` (slug, nome, ativa, cor_primaria) é a raiz do isolamento.
  `loja_id` (FK pra `lojas`) existe em `produtos`, `pedidos`,
  `push_subscriptions`, `loja_config`, `configuracoes_pagamento_secretas`,
  `perfis_mercadopago_clientes`.
- `loja_admins` (loja_id, perfil_id) vincula um `perfil` como admin de uma
  loja específica. Um perfil pode admin mais de uma loja.
- `perfis.is_super_admin` distingue o super-admin da plataforma (gerencia
  todas as lojas, painel em `/super-admin`) do admin de loja comum
  (`is_admin_da_loja(loja_id)`). NUNCA usar `auth.role() = 'authenticated'`
  sozinho pra proteger dado de admin ou de uma loja — sempre checar
  `is_admin_da_loja(loja_id)` ou `is_super_admin()`.
- Toda RPC que insere/atualiza dado de loja revalida `loja_id` no servidor
  (ex: `criar_pedido` só aceita item cujo produto pertença à `loja_id`
  informada — um `loja_id` forjado no client não encontra o produto e o
  pedido falha). Não confiar em `loja_id` vindo do client sem essa checagem.
- Rotas do app cliente/admin ficam sob `/l/[lojaSlug]/*`
  ([src/app/l/[lojaSlug]](src/app/l/[lojaSlug])); a raiz `/` redireciona pra
  loja padrão (`NEXT_PUBLIC_LOJA_PADRAO_SLUG` no `.env.local`).
- Super-admin cadastra lojas novas via RPC `criar_loja` (painel em
  [src/app/super-admin](src/app/super-admin)).
- Branding por loja: `lojas.cor_primaria`, aplicado via
  [src/lib/loja/cores.ts](src/lib/loja/cores.ts) e `loja-context.tsx`.

## Stack decidida

- Next.js (App Router) + TypeScript + Tailwind CSS
- Supabase (Postgres + Auth) como backend
- Gateway de pagamento configurável por loja: Mercado Pago ou PagBank
  (`loja_config.gateway_pagamento_ativo`), ver [src/lib/pagamento](src/lib/pagamento)
- Deploy: Vercel

## Fluxo do pedido

1. Cliente escolhe produtos → resumo do pedido → paga via Mercado Pago
2. Pedido só aparece pro admin DEPOIS que o pagamento é confirmado
3. Status: `aguardando_pagamento` → `recebido` → `em_preparo` → `finalizado`
   (ou `cancelado`, decidido pelo admin)
4. Quando finalizado: notificação no site (push) + WhatsApp automático pro cliente

## Cadastro / login

- Cadastro pede: nome, sobrenome, e-mail, celular, senha (SEM CPF — decisão
  explícita, não adicionar CPF de volta sem confirmar com o usuário)
- Login: e-mail OU celular + senha
- Autenticação real via Supabase Auth (auth.users), com tabela `perfis`
  (nome, sobrenome, celular, is_admin, notificacoes_cardapio) ligada por id

## Cardápio

- Produtos têm campo `disponivel_hoje` (boolean) — cobre cardápio fixo,
  variável (prato do dia) ou misto, sem precisar de duas estruturas diferentes.

## Banco de dados

Projeto Supabase: `Trailer Vila Mackenzie` (`ggixuniprvuulopbdtgs`). Schema
gerenciado por migrations do Supabase (histórico completo no próprio
projeto, não em arquivo local — `schema-ifood-condominio.sql` na raiz do
repo é só um snapshot do schema **single-tenant antigo** e está desatualizado,
não usar como fonte de verdade).

Tabelas: `lojas`, `loja_admins`, `loja_config`, `configuracoes_pagamento_secretas`,
`perfis`, `perfis_mercadopago_clientes`, `produtos`, `produto_tamanhos`,
`pedidos`, `pedido_itens`, `push_subscriptions`, `clientes_loja`,
`transacoes`, `campanhas`. RLS habilitado em todas.

`clientes_loja` (resumo de pedidos por cliente) e `transacoes` (um registro
por pedido pago, com taxa/valor líquido do gateway) são mantidas
automaticamente pelo trigger `trg_sincroniza_cliente_e_transacao` em
`pedidos` — a aplicação nunca escreve nelas direto. `campanhas` (marketing)
é escrita normal via client, RLS por `is_admin_da_loja(loja_id)`.

Funções principais: `criar_pedido` (valida loja/produto/tamanho no servidor),
`atualizar_status_pedido`, `confirmar_pagamento_pedido` (chamada só pelo
backend via webhook), `buscar_email_login` (resolve celular/e-mail pro
Supabase Auth), `criar_loja` (só super-admin), `atualizar_branding_loja`,
`is_admin_da_loja(loja_id)`, `is_super_admin()`.

O projeto Supabase pode ficar pausado por economia de slot (plano free tem
limite de projetos ativos simultâneos) — se uma query falhar por isso,
reativar via MCP do Supabase ou painel antes de investigar como bug de código.

## Identidade visual (Trailler)

- Fontes: Baloo 2 (display/wordmark) + Nunito (corpo/UI), Google Fonts
- Cores: gradiente laranja→vermelho escuro (#F2811E → #7C1C1C / #5E1414),
  fundo claro (#FAF8F6), texto escuro (#221E1C)
- 10 telas de referência (HTML/CSS/JS autocontidos, protótipos estáticos,
  sem estado compartilhado entre arquivos — isso é esperado nesses arquivos):
  1-capa, 2-login, 3-home, 4-produto, 5-pagamento, 6-cadastro,
  7-acompanhamento, 8-perfil, 9-admin-pedidos, 10-admin-cardapio

## Pendências / decisões em aberto

- Gateway do WhatsApp automático (mensagem de "pedido pronto") ainda não
  escolhido: Meta Cloud API oficial vs. intermediário pago (Twilio, Z-API).
  NÃO supor um provedor sem perguntar.
- Fluxo exato do checkout Mercado Pago (reservar pedido enquanto aguarda
  pagamento, expirar se não pagar) ainda não desenhado em detalhe.
- Ao implementar Mercado Pago, PagBank ou a API de WhatsApp: checar a
  documentação atual antes de escrever código — não inventar nomes de
  método/endpoint.

## Projeto irmão (não confundir)

Existe outro projeto separado do mesmo usuário: um site + sistema de
agendamento para "Spa O Ametista Beauty" — identidade visual totalmente
diferente (editorial, marfim/ametista). Não é este projeto.
