-- Novo status 'retirado': o pedido pronto ('finalizado' = aguardando retirada)
-- vira 'retirado' quando o cliente busca, e sai da tela Pedidos Novos.
-- Aditiva: pedidos existentes não mudam. Aplicar ANTES do deploy do código.
alter table pedidos drop constraint if exists pedidos_status_check;
alter table pedidos add constraint pedidos_status_check
  check (status in ('aguardando_pagamento','recebido','em_preparo','finalizado','retirado','cancelado'));

create or replace function atualizar_status_pedido(p_id uuid, p_novo_status text)
returns void
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_loja_id uuid;
  v_tempo_preparo int;
begin
  select loja_id into v_loja_id from pedidos where id = p_id;
  if v_loja_id is null then
    raise exception 'Pedido não encontrado';
  end if;

  if not is_admin_da_loja(v_loja_id) then
    raise exception 'Apenas o admin da loja pode alterar o status do pedido';
  end if;
  if p_novo_status not in ('em_preparo','finalizado','retirado','cancelado') then
    raise exception 'Status inválido: %', p_novo_status;
  end if;

  if p_novo_status = 'em_preparo' then
    select tempo_preparo_minutos into v_tempo_preparo from loja_config where loja_id = v_loja_id;
    update pedidos
    set status = p_novo_status,
        pronto_estimado_em = now() + make_interval(mins => coalesce(v_tempo_preparo, 20)),
        atualizado_em = now()
    where id = p_id;
  else
    update pedidos set status = p_novo_status, atualizado_em = now() where id = p_id;
  end if;
end;
$$;

grant execute on function atualizar_status_pedido(uuid, text) to authenticated;
