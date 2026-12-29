-- Aplicada em 29/12/2026 (produção, projeto "Trailer Vila Mackenzie"), em 3 passos
-- (papeis_equipe, depois 2 correções de grant: revoke precisa ser "from public", não só
-- "from anon" — função nova ganha execute via PUBLIC, não só via anon/authenticated).
--
-- Relatório TeiFood x BigDim (29/12/2026), item 13: usuários e permissões — papel de
-- atendente sem ver financeiro nem mudar preço. loja_admins ganha "papel"; quem já
-- existe vira 'dono' (comportamento de hoje, sem mudança pra ninguém).

alter table loja_admins add column papel text not null default 'dono' check (papel in ('dono', 'gerente', 'atendente'));

-- papel do usuário logado nessa loja; sem sessão (import de serviço, cron) ou sem
-- linha em loja_admins (super admin) conta como 'dono' — só restringe quem É atendente.
create or replace function public.admin_papel_da_loja(p_loja_id uuid)
 RETURNS text
 LANGUAGE sql
 STABLE
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select coalesce((select papel from loja_admins where loja_id = p_loja_id and perfil_id = auth.uid()), 'dono');
$function$;

create or replace function public.is_admin_financeiro_da_loja(p_loja_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select is_admin_da_loja(p_loja_id) and admin_papel_da_loja(p_loja_id) <> 'atendente';
$function$;

-- financeiro (transações e credenciais de gateway) fica fora do alcance do atendente
drop policy "transacoes: admin da loja le" on transacoes;
create policy "transacoes: admin da loja le" on transacoes for select using (is_admin_financeiro_da_loja(loja_id));

drop policy "configuracoes_pagamento_secretas: admin da loja le" on configuracoes_pagamento_secretas;
create policy "configuracoes_pagamento_secretas: admin da loja le" on configuracoes_pagamento_secretas for select using (is_admin_financeiro_da_loja(loja_id));
drop policy "configuracoes_pagamento_secretas: admin da loja atualiza" on configuracoes_pagamento_secretas;
create policy "configuracoes_pagamento_secretas: admin da loja atualiza" on configuracoes_pagamento_secretas for update using (is_admin_financeiro_da_loja(loja_id));

-- atendente não cadastra produto (define preço) nem muda preço de produto/tamanho já existente;
-- pausar/reativar (ativo, disponivel_hoje) continua liberado, porque não mexe em preço.
-- Duas funções (uma por tabela), de propósito: NEW/OLD são "record" genérico num trigger
-- compartilhado, e o plpgsql cacheia o acesso a campo por função+linha — misturar
-- new.loja_id (produtos) e new.produto_id (produto_tamanhos) na mesma função arrisca
-- "record new has no field..." quando as duas tabelas disparam a mesma função intercaladas.
create or replace function public._bloquear_preco_atendente_produtos()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if admin_papel_da_loja(new.loja_id) <> 'atendente' then return new; end if;
  if tg_op = 'INSERT' then
    raise exception 'atendente_nao_pode_cadastrar_produto';
  end if;
  if new.preco is distinct from old.preco then
    raise exception 'atendente_nao_pode_mudar_preco';
  end if;
  return new;
end $function$;

create or replace function public._bloquear_preco_atendente_tamanhos()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_loja uuid;
begin
  select loja_id into v_loja from produtos where id = new.produto_id;
  if admin_papel_da_loja(v_loja) <> 'atendente' then return new; end if;
  if tg_op = 'INSERT' then
    raise exception 'atendente_nao_pode_cadastrar_produto';
  end if;
  if new.preco is distinct from old.preco then
    raise exception 'atendente_nao_pode_mudar_preco';
  end if;
  return new;
end $function$;

drop trigger if exists produtos_bloquear_preco_atendente on produtos;
create trigger produtos_bloquear_preco_atendente before insert or update on produtos for each row execute function _bloquear_preco_atendente_produtos();

drop trigger if exists produto_tamanhos_bloquear_preco_atendente on produto_tamanhos;
create trigger produto_tamanhos_bloquear_preco_atendente before insert or update on produto_tamanhos for each row execute function _bloquear_preco_atendente_tamanhos();

-- equipe da loja: listar, trocar papel, remover (só o dono mexe; nunca fica sem dono)
create or replace function public.loja_equipe(p_loja_id uuid)
 RETURNS table(perfil_id uuid, nome text, sobrenome text, email text, papel text, eh_voce boolean)
 LANGUAGE plpgsql
 STABLE
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if not is_admin_da_loja(p_loja_id) then return; end if;
  return query
    select la.perfil_id, p.nome, p.sobrenome, u.email::text, la.papel, la.perfil_id = auth.uid()
    from loja_admins la
    join perfis p on p.id = la.perfil_id
    join auth.users u on u.id = la.perfil_id
    where la.loja_id = p_loja_id
    order by la.criado_em;
end $function$;

create or replace function public.loja_equipe_mudar_papel(p_loja_id uuid, p_perfil_id uuid, p_papel text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if admin_papel_da_loja(p_loja_id) <> 'dono' or not is_admin_da_loja(p_loja_id) then
    raise exception 'só o dono da loja muda o papel da equipe';
  end if;
  if p_papel not in ('dono', 'gerente', 'atendente') then
    raise exception 'papel inválido';
  end if;
  if p_papel <> 'dono' and not exists (
    select 1 from loja_admins where loja_id = p_loja_id and papel = 'dono' and perfil_id <> p_perfil_id
  ) then
    raise exception 'a loja precisa de pelo menos um dono';
  end if;
  update loja_admins set papel = p_papel where loja_id = p_loja_id and perfil_id = p_perfil_id;
end $function$;

create or replace function public.loja_equipe_remover(p_loja_id uuid, p_perfil_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if admin_papel_da_loja(p_loja_id) <> 'dono' or not is_admin_da_loja(p_loja_id) then
    raise exception 'só o dono da loja remove alguém da equipe';
  end if;
  if p_perfil_id = auth.uid() then
    raise exception 'você não pode se remover da equipe';
  end if;
  delete from loja_admins where loja_id = p_loja_id and perfil_id = p_perfil_id;
end $function$;

-- função nova ganha "execute" pra PUBLIC por padrão (não só anon/authenticated): revogar
-- de "public" mesmo, senão anon continua passando por essa brecha.
revoke execute on function public.admin_papel_da_loja(uuid) from public;
revoke execute on function public.is_admin_financeiro_da_loja(uuid) from public;
revoke execute on function public._bloquear_preco_atendente_produtos() from public;
revoke execute on function public._bloquear_preco_atendente_tamanhos() from public;
revoke execute on function public.loja_equipe(uuid) from public;
revoke execute on function public.loja_equipe_mudar_papel(uuid, uuid, text) from public;
revoke execute on function public.loja_equipe_remover(uuid, uuid) from public;

grant execute on function public.admin_papel_da_loja(uuid) to authenticated, service_role;
grant execute on function public.is_admin_financeiro_da_loja(uuid) to authenticated, service_role;
grant execute on function public.loja_equipe(uuid) to authenticated, service_role;
grant execute on function public.loja_equipe_mudar_papel(uuid, uuid, text) to authenticated, service_role;
grant execute on function public.loja_equipe_remover(uuid, uuid) to authenticated, service_role;
-- as duas de trigger (_bloquear_preco_atendente_*) ficam sem grant nenhum: só o
-- executor de triggers chama, nunca o app direto.
