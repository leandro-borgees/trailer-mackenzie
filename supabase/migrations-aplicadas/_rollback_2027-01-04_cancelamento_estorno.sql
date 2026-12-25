-- Volta às definições que estavam no ar em 24/12/2026. Estornos já marcados continuam marcados.
create or replace function _estoque_marcar_estorno()
returns trigger language plpgsql set search_path to 'public' as $$
begin
  if new.status = 'cancelado' and old.status = 'aguardando_pagamento' and old.estoque_pendente_em is not null then
    new.estorno_pendente_em := now();
  end if;
  return new;
end $$;
alter function _estoque_marcar_estorno() security invoker;

create or replace function sincroniza_cliente_e_transacao_pedido()
returns trigger language plpgsql security definer set search_path to 'public' as $$
begin
  if new.origem <> 'proprio' or new.cliente_id is null then
    return new;
  end if;

  if new.status = 'aguardando_pagamento' then
    return new;
  end if;

  insert into transacoes (pedido_id, loja_id, cliente_id, valor, gateway, metodo, status)
  values (new.id, new.loja_id, new.cliente_id, new.valor_total, new.pagamento_gateway, new.pagamento_metodo, new.status)
  on conflict (pedido_id) do update
    set valor = excluded.valor,
        gateway = excluded.gateway,
        metodo = excluded.metodo,
        status = excluded.status,
        atualizado_em = now();

  insert into clientes_loja (loja_id, cliente_id, pedidos, total_gasto, primeiro_pedido_em, ultimo_pedido_em)
  values (new.loja_id, new.cliente_id, 1, new.valor_total, new.criado_em, new.criado_em)
  on conflict (loja_id, cliente_id) do update
    set pedidos = (
          select count(*) from pedidos
          where loja_id = new.loja_id and cliente_id = new.cliente_id and status <> 'aguardando_pagamento'
        ),
        total_gasto = (
          select coalesce(sum(valor_total), 0) from pedidos
          where loja_id = new.loja_id and cliente_id = new.cliente_id and status <> 'aguardando_pagamento'
        ),
        ultimo_pedido_em = greatest(clientes_loja.ultimo_pedido_em, new.criado_em),
        atualizado_em = now();

  return new;
end $$;
