-- Desfaz 2027-01-10_pagar_na_entrega. Falha se houver pedido pago com forma nova (não se apaga venda).
-- Antes: publicar a versão do app sem "pagar na entrega".
drop trigger if exists pedidos_na_entrega_recusado on pedidos;
drop trigger if exists pedidos_na_entrega_cancelado on pedidos;
drop trigger if exists pedidos_guarda_recebimento on pedidos;
drop function if exists pedido_confirmar_na_entrega(uuid, text, numeric), pedido_registrar_recebimento(uuid, text), _guarda_recebimento(), _na_entrega_recusado();
drop view vw_pedidos_admin;
create view vw_pedidos_admin with (security_invoker = true) as
  select id, cliente_id, status, valor_total, pagamento_gateway, pagamento_metodo, pagamento_referencia, criado_em, atualizado_em, loja_id,
    pronto_estimado_em, origem, origem_pedido_id, origem_codigo, cliente_nome_externo, cliente_celular_externo, origem_dados, tipo_entrega,
    endereco_entrega, distancia_km, taxa_entrega, entrega_status, entrega_dados, pronto_em, saiu_em, concluido_em, integracao_id, origem_nome,
    canal, cupom_desconto, numero
  from pedidos where status <> 'aguardando_pagamento';
grant select on vw_pedidos_admin to authenticated;
drop trigger trg_sincroniza_cliente_e_transacao on pedidos;
create trigger trg_sincroniza_cliente_e_transacao after insert or update of status on pedidos
  for each row execute function sincroniza_cliente_e_transacao_pedido();
create or replace function public.sincroniza_cliente_e_transacao_pedido() returns trigger language plpgsql security definer set search_path to 'public' as $function$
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
end $function$;
alter table pedidos drop constraint pedidos_pagamento_metodo_check;
alter table pedidos add constraint pedidos_pagamento_metodo_check check (pagamento_metodo in ('pix','debito','credito','dinheiro','fiado','misto'));
alter table pedidos drop column recebimento_pendente, drop column pago_em, drop column troco_para;
alter table loja_config drop column na_entrega_formas, drop column na_entrega_aceite, drop column na_entrega_valor_max;
