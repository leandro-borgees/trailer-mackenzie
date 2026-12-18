-- Desfaz a etapa B. PRÉ-CONDIÇÃO: nenhuma loja com 2+ contas do mesmo canal (senão o unique abaixo falha).
-- Conferir antes: select loja_id, provedor, count(*) from loja_integracoes group by 1,2 having count(*) > 1;
drop function if exists public.integracao_multiplas_contas_ativas();
drop index if exists public.uq_loja_integracoes_nome;
drop index if exists public.uq_loja_integracoes_merchant;
create unique index uq_loja_integracoes_merchant on public.loja_integracoes (provedor, merchant_id) where merchant_id is not null;
drop index if exists public.idx_loja_integracoes_loja_prov;
alter table public.loja_integracoes add constraint loja_integracoes_loja_id_provedor_key unique (loja_id, provedor);
