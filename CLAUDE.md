# Trailler — Vila Mackenzie

Mini-iFood para UM ÚNICO food truck dentro de um condomínio (Vila Mackenzie).
Não é marketplace multi-loja — a home já abre direto no cardápio dessa loja.

## Contexto do negócio

- Food truck já existe e é administrado por outra pessoa (não é o dono do projeto).
- Dono do food truck demonstrou interesse no projeto.
- Retirada é só presencial no local, sem entrega em apartamento.
- Condomínio tem ~1.200 moradores, nem todos compram.
- Faixa de preço de assinatura considerada: R$ 80–150/mês (referência de mercado
  pesquisada, não é preço fechado).

## Stack decidida

- Next.js (App Router) + TypeScript + Tailwind CSS
- Supabase (Postgres + Auth) como backend
- Mercado Pago para pagamento online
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

Schema completo em `schema-ifood-condominio.sql` (rodar no SQL Editor do
Supabase, projeto ainda não criado). Tabelas: `perfis`, `produtos`,
`pedidos`, `pedido_itens`, `push_subscriptions`. RLS habilitado em tudo.
Função `is_admin()` distingue admin de cliente comum — os dois são
"authenticated" no Supabase, então NUNCA usar `auth.role() = 'authenticated'`
sozinho pra proteger dado de admin.

Funções principais: `criar_pedido`, `atualizar_status_pedido`,
`confirmar_pagamento_pedido` (chamada só pelo backend via webhook),
`buscar_email_login` (resolve celular/e-mail pro Supabase Auth).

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
- Ao implementar Mercado Pago ou a API de WhatsApp: checar a documentação
  atual antes de escrever código — não inventar nomes de método/endpoint.
- Projeto Supabase ainda não foi criado (usuário vai criar uma conta nova).

## Projeto irmão (não confundir)

Existe outro projeto separado do mesmo usuário: um site + sistema de
agendamento para "Spa O Ametista Beauty" — identidade visual totalmente
diferente (editorial, marfim/ametista). Não é este projeto.
