-- Auditoria de permissões (2026-10-06). Ver docs/auditoria-seguranca.md.

-- 1) CRÍTICO: qualquer usuário logado podia dar PATCH em perfis e virar super admin
--    (is_super_admin / is_admin), pois a policy "dono atualiza" só confere id = auth.uid().
--    Escrita em perfis só nas colunas de dados pessoais; flags de admin só por service_role/SQL.
revoke insert, update on public.perfis from anon, authenticated;
grant update (nome, sobrenome, celular, notificacoes_cardapio) on public.perfis to authenticated;

-- 2) anon nunca escreve direto em tabela (as policies já exigem auth.uid()/admin; defesa em profundidade).
revoke insert, update, delete, truncate on all tables in schema public from anon;

-- 3) Funções que só fazem sentido logado (todas já validam admin/uid por dentro).
revoke execute on function public.atualizar_branding_loja(uuid, text) from public, anon;
revoke execute on function public.atualizar_entrega_pedido(uuid, text) from public, anon;
revoke execute on function public.atualizar_preferencia_notificacao(boolean) from public, anon;
revoke execute on function public.atualizar_status_pedido(uuid, text) from public, anon;
revoke execute on function public.criar_loja(text, text) from public, anon;
revoke execute on function public.criar_pedido(uuid, jsonb, text, text) from public, anon;
revoke execute on function public.definir_mercadopago_customer_id(uuid, text) from public, anon;
-- só usada por dentro de criar_pedido (security definer): ninguém de fora precisa chamar.
revoke execute on function public.percentual_promocao(uuid, uuid, text) from public, anon, authenticated;

-- 4) Função nova NÃO nasce mais chamável por anon/authenticated (dar grant explícito quando precisar).
alter default privileges for role postgres in schema public revoke execute on functions from public, anon, authenticated;
