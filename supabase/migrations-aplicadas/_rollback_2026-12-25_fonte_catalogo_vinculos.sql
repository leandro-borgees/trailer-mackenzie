-- Desfaz 2026-12-25_fonte_catalogo_vinculos.sql. Recusa se já houver regularização (auditoria) ou vínculo de variação/adicional.
do $$
begin
  if exists (select 1 from public.estoque_regularizacoes) then raise exception 'Existem regularizações gravadas: exporte e arquive antes de desfazer.'; end if;
  if exists (select 1 from public.produto_vinculos_externos where tipo <> 'item') then raise exception 'Existem vínculos de variação/adicional: exporte antes de desfazer.'; end if;
end $$;
drop function public.estoque_regularizar_item(uuid, uuid, uuid, uuid, boolean);
drop table public.estoque_regularizacoes;
drop index public.uq_estoque_mov_regularizacao;
delete from public.estoque_movimentos where tipo = 'regularizacao';
drop index public.uq_estoque_mov_pedido;
create unique index uq_estoque_mov_pedido on public.estoque_movimentos (pedido_id, produto_id, tipo) where pedido_id is not null;
alter table public.estoque_movimentos drop constraint estoque_movimentos_tipo_check;
alter table public.estoque_movimentos add constraint estoque_movimentos_tipo_check
  check (tipo in ('inicial', 'entrada', 'perda', 'ajuste', 'venda', 'retorno', 'perda_cancelamento'));
alter table public.estoque_movimentos drop column pedido_item_id;
drop index public.uq_vinculo_externo;
delete from public.produto_vinculos_externos where origem = 'sugerido';
alter table public.produto_vinculos_externos
  drop constraint vinculo_tipo_alvo, drop column tipo, drop column tamanho_id, drop column opcao_id, drop column origem, drop column confirmado_por, drop column confirmado_em;
alter table public.produto_vinculos_externos add constraint produto_vinculos_externos_integracao_id_item_externo_id_key unique (integracao_id, item_externo_id);
-- _item_externo_produto: recriar a versão de 2026-12-24_multiplas_contas_a.sql.
drop function public.integracao_definir_fonte_catalogo(uuid, uuid, uuid, uuid);
drop table public.fonte_catalogo_historico;
drop index public.uq_loja_fonte_catalogo;
alter table public.loja_integracoes drop column fonte_catalogo;
