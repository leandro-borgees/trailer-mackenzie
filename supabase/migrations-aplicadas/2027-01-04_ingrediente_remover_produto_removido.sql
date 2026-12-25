-- Ingrediente ficava preso quando o produto que o usava na ficha era removido (ativo = false).
-- Linhas de ficha de produto removido deixam de bloquear e são apagadas junto. Rascunho continua bloqueando.
-- O histórico de pedidos não muda (usa a cópia em pedido_item_insumos). Rollback ao lado.
create or replace function ingrediente_remover(p_id uuid) returns void
language plpgsql security definer set search_path to 'public' as $$
declare v_loja uuid;
begin
  select loja_id into v_loja from ingredientes where id = p_id and ativo for update;
  if v_loja is null or not coalesce(is_admin_da_loja(v_loja), false) then raise exception 'Ingrediente não encontrado.'; end if;
  if exists (
    select 1 from ficha_linhas l join produtos p on p.id = l.produto_id
    where l.ingrediente_id = p_id and (p.ativo or p.rascunho)
  ) then
    raise exception 'Este ingrediente está em uma ficha técnica. Tire-o das fichas antes de remover.';
  end if;
  if _insumo_reservado(p_id) > 0 then raise exception 'Há pedidos aguardando pagamento com este ingrediente.'; end if;
  delete from ficha_linhas where ingrediente_id = p_id;
  update ingredientes set ativo = false where id = p_id;
end $$;
