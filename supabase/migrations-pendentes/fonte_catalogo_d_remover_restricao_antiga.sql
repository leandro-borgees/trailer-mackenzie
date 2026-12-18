-- NÃO APLICADA. Aplicar SÓ depois de publicar o código que faz upsert por (integracao_id, tipo, item_externo_id):
-- o código anterior grava o vínculo pela restrição antiga e quebraria a importação de cardápio.
-- Necessária antes de criar vínculo de variação/adicional (o mesmo id externo pode existir como item e como opção).
-- Desfazer: alter table public.produto_vinculos_externos add constraint produto_vinculos_externos_integracao_id_item_externo_id_key unique (integracao_id, item_externo_id);
-- (se a migration C for revertida depois desta, rodar essa linha junto)
set local lock_timeout = '3s';
alter table public.produto_vinculos_externos drop constraint produto_vinculos_externos_integracao_id_item_externo_id_key;
