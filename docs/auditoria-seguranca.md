# Auditoria de segurança do banco — 2026-10-06

Escopo: schema `public` do Supabase `ggixuniprvuulopbdtgs` (funções, grants de tabela, RLS, views) + `get_advisors` de segurança.
Migration aplicada: `supabase/migrations-aplicadas/2026-10-06_auditoria_permissoes.sql`.

## Achado crítico (corrigido): virar super admin pelo próprio perfil

A policy `perfis: dono atualiza` só conferia `id = auth.uid()` e `authenticated` tinha UPDATE em TODAS as colunas de `perfis`,
inclusive `is_super_admin` e `is_admin`. Qualquer cliente logado podia fazer `PATCH /rest/v1/perfis?id=eq.<seu id>` com
`{"is_super_admin": true}`. Como `is_admin_da_loja()` devolve true para super admin, isso daria leitura/escrita em TODAS as lojas
(pedidos, clientes, tokens do gateway em `configuracoes_pagamento_secretas`, etc.). NÃO foi explorado em produção (só leitura de
catálogo). Conferido em 2026-10-06: só existe UM perfil com `is_super_admin`/`is_admin` (o do dono do projeto), então não há sinal de exploração.

Correção: `revoke insert, update on perfis from anon, authenticated` + `grant update (nome, sobrenome, celular, notificacoes_cardapio)
to authenticated`. O app nunca escreve em `perfis` pelo cliente (cadastro usa o trigger `handle_new_user`; notificação usa a RPC
`atualizar_preferencia_notificacao`, que é SECURITY DEFINER e segue funcionando). Flags de admin agora só mudam por SQL/service_role.

## Funções (`public`)

Todas as funções SECURITY DEFINER validam permissão por dentro (`is_admin_da_loja`, `is_super_admin` ou `auth.uid()`), então nenhuma
estava aberta de fato, mas `anon` podia chamá-las. Revogado de `anon` (e de `public`): `atualizar_branding_loja`, `atualizar_entrega_pedido`,
`atualizar_preferencia_notificacao`, `atualizar_status_pedido`, `criar_loja`, `criar_pedido`, `definir_mercadopago_customer_id`.
`percentual_promocao` só é usada por dentro de `criar_pedido`: revogada de `anon`, `authenticated` e `public`.

Mantidas de propósito para `anon` (o advisor ainda lista, é esperado):
- `buscar_email_login`: o login por celular precisa dela antes de autenticar. **Risco conhecido:** qualquer pessoa descobre o e-mail
  de um celular cadastrado (enumeração). Melhoria futura: mover para uma rota de servidor com limite de tentativas (rate limit) e service_role.
- `is_admin`, `is_admin_da_loja`, `is_super_admin`: usadas dentro de policies; devolvem false para anon.
- `loja_aberta_agora`: o cardápio público usa.
Só service_role (já estavam certas): `_criar_pedido_core`, `confirmar_pagamento_pedido`, `criar_pedido_entrega`, `ifood_*`, `handle_new_user`,
`sincroniza_cliente_e_transacao_pedido`.

Prevenção: `alter default privileges for role postgres in schema public revoke execute on functions from public, anon, authenticated`.
Função nova agora NASCE sem permissão para ninguém além do dono/service_role; dar `grant execute` explícito só a quem precisa
(e lembrar: para função só-service_role, revogar de `anon` E `authenticated`).

## Tabelas / RLS

RLS ligada em todas as 28 tabelas/views de `public`. Policies revisadas uma a uma: dado de loja só com `is_admin_da_loja(loja_id)`,
dado do cliente só com `auth.uid()`; leitura pública só onde é cardápio (lojas ativas, loja_config, produtos ativos, grupos/opções/tamanhos,
promoções vigentes). `vw_pedidos_admin` é `security_invoker=true` (respeita a RLS de `pedidos`). `loja_integracoes_secretas` tem RLS sem
policy de propósito (só service_role; o advisor avisa como INFO). Defesa em profundidade aplicada: `anon` perdeu INSERT/UPDATE/DELETE/TRUNCATE
em todas as tabelas (nenhuma policy deixava anon escrever).

Pontos aceitos (por desenho, sem mudança):
- Admin de uma loja pode atualizar qualquer coluna dos pedidos da própria loja (inclui `valor_total` e `status`). É o dono do negócio; se um dia
  houver multi-operador com papéis, restringir por coluna.
- Admin da loja lê `configuracoes_pagamento_secretas` (tokens do gateway) pela policy; a tela de Pagamentos depende disso.

## Advisors depois da correção

Restam: INFO `loja_integracoes_secretas` sem policy (intencional); WARN das funções acima mantidas de propósito; WARN
`auth_leaked_password_protection` (toggle do painel do Supabase Auth, não dá para ligar por SQL/MCP: **ação do dono**, Authentication >
Policies/Providers > Email > "Prevent use of leaked passwords"; exige plano Pro, ver nota do Supabase).

## Verificação feita
- `has_column_privilege`: `authenticated` só atualiza `nome, sobrenome, celular, notificacoes_cardapio` em `perfis`; sem INSERT.
- `has_function_privilege`: `anon` sem `criar_pedido`; `authenticated` com `criar_pedido`; `anon` ainda com `buscar_email_login` e `loja_aberta_agora`.
- NÃO exercitado logado no navegador (sem login de lojista/cliente aqui): fluxo de login por celular, criar pedido, mudar status no painel.
  Pelo código, todos usam funções e colunas que continuaram liberadas.
