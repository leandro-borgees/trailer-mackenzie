-- VÁRIAS CONTAS (iFood/99Food) NA MESMA LOJA, ETAPA B (libera a 2ª conta). NÃO APLICADA.
-- SÓ aplicar DEPOIS da etapa A e DEPOIS de o código novo estar publicado: o código antigo presume uma conta
-- por loja (`.maybeSingle()` falharia com duas). O botão "Adicionar outra loja" só aparece quando a função
-- integracao_multiplas_contas_ativas() existe (criada aqui).
-- Voltar atrás: _rollback_2026-12-24_multiplas_contas_b.sql (exige que cada loja tenha no máximo 1 conta por canal).

-- Uma loja pode ter várias contas do mesmo canal.
alter table public.loja_integracoes drop constraint loja_integracoes_loja_id_provedor_key;
create index idx_loja_integracoes_loja_prov on public.loja_integracoes (loja_id, provedor);

-- A mesma loja do marketplace não pode estar ativa em duas contas (nesta loja ou noutra). Conta desconectada
-- guarda o merchant_id pro histórico dos pedidos e não bloqueia reconectar em outro lugar.
drop index public.uq_loja_integracoes_merchant;
create unique index uq_loja_integracoes_merchant on public.loja_integracoes (provedor, merchant_id)
  where merchant_id is not null and status <> 'desconectada';

-- Nome curto: único por loja e canal (senão o selo "iFood · Nome" não distingue as contas).
create unique index uq_loja_integracoes_nome on public.loja_integracoes (loja_id, provedor, lower(nome_curto))
  where nome_curto is not null;

create function public.integracao_multiplas_contas_ativas()
returns boolean
language sql
immutable
set search_path to 'public'
as $$ select true $$;
revoke all on function public.integracao_multiplas_contas_ativas() from public, anon, authenticated;
grant execute on function public.integracao_multiplas_contas_ativas() to service_role;
