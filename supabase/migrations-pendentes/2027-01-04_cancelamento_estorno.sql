-- Cancelamento de pedido do site:
-- 1) pedido nunca pago que é cancelado não vira transação nem entra no total do cliente;
-- 2) pedido PAGO cancelado fica com estorno pendente até o lojista confirmar (não há devolução automática).
-- Não mexe em _criar_pedido_core.

create or replace function _estoque_marcar_estorno()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'cancelado' and (
       (old.status = 'aguardando_pagamento' and old.estoque_pendente_em is not null)
       or (old.status in ('recebido', 'em_preparo', 'finalizado', 'retirado')
           and new.origem = 'proprio' and new.pagamento_gateway = 'mercado_pago' and new.valor_total > 0)
     ) then
    new.estorno_pendente_em := coalesce(new.estorno_pendente_em, now());
    -- pedido já pago tem a transação: o gatilho que a atualiza não mexe no estorno
    update transacoes set estorno_status = 'pendente', atualizado_em = now()
      where pedido_id = new.id and estorno_status is distinct from 'feito';
  end if;
  return new;
end $$;
revoke all on function _estoque_marcar_estorno() from public, anon, authenticated;

create or replace function sincroniza_cliente_e_transacao_pedido()
returns trigger language plpgsql security definer set search_path to 'public' as $$
begin
  if new.origem <> 'proprio' or new.cliente_id is null then
    return new;
  end if;

  if new.status = 'aguardando_pagamento' then
    return new;
  end if;

  if new.status = 'cancelado' and tg_op = 'UPDATE' and (
       (old.status = 'aguardando_pagamento' and old.estoque_pendente_em is null)
       or (old.status = 'cancelado' and not exists (select 1 from transacoes where pedido_id = new.id))
     ) then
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
          select count(*) from pedidos p
          where p.loja_id = new.loja_id and p.cliente_id = new.cliente_id and p.status <> 'aguardando_pagamento'
            and (p.status <> 'cancelado' or exists (select 1 from transacoes t where t.pedido_id = p.id))
        ),
        total_gasto = (
          select coalesce(sum(p.valor_total), 0) from pedidos p
          where p.loja_id = new.loja_id and p.cliente_id = new.cliente_id and p.status <> 'aguardando_pagamento'
            and (p.status <> 'cancelado' or exists (select 1 from transacoes t where t.pedido_id = p.id))
        ),
        ultimo_pedido_em = greatest(clientes_loja.ultimo_pedido_em, new.criado_em),
        atualizado_em = now();

  return new;
end $$;
