-- Volta a versão de 2026-12-22 (qualquer linha de ficha bloqueia).
create or replace function ingrediente_remover(p_id uuid) returns void
language plpgsql security definer set search_path to 'public' as $$
declare v_loja uuid;
begin
  select loja_id into v_loja from ingredientes where id = p_id and ativo for update;
  if v_loja is null or not coalesce(is_admin_da_loja(v_loja), false) then raise exception 'Ingrediente não encontrado.'; end if;
  if exists (select 1 from ficha_linhas where ingrediente_id = p_id) then
    raise exception 'Este ingrediente está em uma ficha técnica. Tire-o das fichas antes de remover.';
  end if;
  if _insumo_reservado(p_id) > 0 then raise exception 'Há pedidos aguardando pagamento com este ingrediente.'; end if;
  update ingredientes set ativo = false where id = p_id;
end $$;
