-- Pagar na entrega ou retirada. Ligado por loja (na_entrega_formas vazio = desligado).
-- O pedido a receber entra na cozinha (ou espera o aceite, em 'recebido') sem contar como venda.
alter table loja_config
  add column na_entrega_formas text[] not null default '{}' check (na_entrega_formas <@ array['dinheiro','debito_entrega','credito_entrega','vr_alelo','va_alelo','vr_pluxee','va_pluxee','ticket']),
  add column na_entrega_aceite boolean not null default true,
  add column na_entrega_valor_max numeric(10,2) check (na_entrega_valor_max > 0);
alter table pedidos
  add column recebimento_pendente boolean not null default false,
  add column pago_em timestamptz,
  add column troco_para numeric(10,2);
alter table pedidos drop constraint pedidos_pagamento_metodo_check;
alter table pedidos add constraint pedidos_pagamento_metodo_check
  check (pagamento_metodo in ('pix','debito','credito','fiado','misto','dinheiro','debito_entrega','credito_entrega','vr_alelo','va_alelo','vr_pluxee','va_pluxee','ticket'));

create or replace function public.sincroniza_cliente_e_transacao_pedido() returns trigger language plpgsql security definer set search_path to 'public' as $function$
begin
  if new.origem <> 'proprio' or new.cliente_id is null then
    return new;
  end if;

  -- a pagar na entrega: ainda não é venda (entra quando a loja registrar o recebimento)
  if new.status = 'aguardando_pagamento' or new.recebimento_pendente then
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
          where p.loja_id = new.loja_id and p.cliente_id = new.cliente_id and p.status <> 'aguardando_pagamento' and not p.recebimento_pendente
            and (p.status <> 'cancelado' or exists (select 1 from transacoes t where t.pedido_id = p.id))
        ),
        total_gasto = (
          select coalesce(sum(p.valor_total), 0) from pedidos p
          where p.loja_id = new.loja_id and p.cliente_id = new.cliente_id and p.status <> 'aguardando_pagamento' and not p.recebimento_pendente
            and (p.status <> 'cancelado' or exists (select 1 from transacoes t where t.pedido_id = p.id))
        ),
        ultimo_pedido_em = greatest(clientes_loja.ultimo_pedido_em, new.criado_em),
        atualizado_em = now();

  return new;
end $function$;
drop trigger trg_sincroniza_cliente_e_transacao on pedidos;
create trigger trg_sincroniza_cliente_e_transacao after insert or update of status, recebimento_pendente on pedidos
  for each row execute function sincroniza_cliente_e_transacao_pedido();

-- vale para qualquer caminho (painel, entregador, integrações)
create function _guarda_recebimento() returns trigger language plpgsql as $$
begin
  if new.status = 'retirado' then
    raise exception 'Registre o recebimento antes de concluir o pedido.';
  end if;
  if old.status = 'recebido' and (new.entrega_status = 'a_caminho' or new.status = 'finalizado') then
    raise exception 'Aceite o pedido antes de avançar.';
  end if;
  return new;
end $$;
create trigger pedidos_guarda_recebimento before update of status, entrega_status on pedidos
  for each row when (old.recebimento_pendente and new.recebimento_pendente) execute function _guarda_recebimento();

-- cancelou depois de receber: estorna no caixa aberto, como a venda do balcão
create trigger pedidos_na_entrega_cancelado after update of status on pedidos
  for each row when (new.pagamento_gateway = 'na_entrega' and new.status = 'cancelado' and old.status is distinct from 'cancelado')
  execute function _balcao_ao_cancelar();

-- recusou antes de preparar: o que foi baixado volta sozinho
create function _na_entrega_recusado() returns trigger language plpgsql security definer set search_path = public as $$
declare r record;
begin
  for r in select distinct produto_id from estoque_movimentos where pedido_id = new.id and tipo = 'venda' loop
    perform estoque_resolver_cancelamento(new.id, r.produto_id, 'retorno');
  end loop;
  perform insumos_resolver_cancelamento(new.id, 'retorno');
  return null;
end $$;
create trigger pedidos_na_entrega_recusado after update of status on pedidos
  for each row when (old.status = 'recebido' and new.status = 'cancelado' and new.recebimento_pendente)
  execute function _na_entrega_recusado();

create function pedido_confirmar_na_entrega(p_id uuid, p_forma text, p_troco numeric default null) returns text
language plpgsql security definer set search_path = public as $$
declare p record; c record; v_cel text; v_status text;
begin
  -- o pedido nasce pelo criar_pedido de sempre (que só conhece gateway online) e vira "na entrega" aqui
  select id, loja_id, cliente_id, valor_total, tipo_entrega into p
    from pedidos where id = p_id and status = 'aguardando_pagamento' and origem = 'proprio'
      and pagamento_referencia is null and estoque_pendente_em is null
    for update;
  if not found then raise exception 'pedido_invalido'; end if;
  select * into c from loja_config where loja_id = p.loja_id;
  if p_forma is null or not (p_forma = any (c.na_entrega_formas)) then raise exception 'forma_indisponivel'; end if;
  if c.na_entrega_valor_max is not null and p.valor_total > c.na_entrega_valor_max then raise exception 'valor_acima'; end if;
  if p_forma <> 'dinheiro' then p_troco := null;
  elsif p_troco is not null and p_troco < p.valor_total then raise exception 'troco_menor'; end if;

  -- um pedido a receber em aberto por celular (há pedido sem conta: o cliente_id não serve)
  select regexp_replace(celular, '\D', '', 'g') into v_cel from perfis where id = p.cliente_id;
  if coalesce(v_cel, '') = '' then raise exception 'sem_celular'; end if;
  perform pg_advisory_xact_lock(hashtextextended(p.loja_id::text || v_cel, 0));
  if exists (
    select 1 from pedidos o join perfis f on f.id = o.cliente_id
    where o.loja_id = p.loja_id and o.recebimento_pendente and o.status not in ('retirado','cancelado')
      and regexp_replace(f.celular, '\D', '', 'g') = v_cel
  ) then raise exception 'pedido_em_aberto'; end if;

  v_status := case when c.na_entrega_aceite then 'recebido' else 'em_preparo' end;
  update pedidos set status = v_status, recebimento_pendente = true, troco_para = p_troco,
    pagamento_gateway = 'na_entrega', pagamento_metodo = p_forma,
    pronto_estimado_em = case when c.na_entrega_aceite then null else now() + make_interval(
      mins => coalesce(c.tempo_preparo_minutos, 20) + case when p.tipo_entrega = 'entrega' then coalesce(c.entrega_acrescimo_min, 0) else 0 end) end,
    atualizado_em = now()
  where id = p_id;
  return v_status;
end $$;

-- false: a forma vai para o caixa, mas o caixa está fechado
create function pedido_registrar_recebimento(p_id uuid, p_forma text) returns boolean
language plpgsql security definer set search_path = public as $$
declare p record; s uuid; v_forma text;
begin
  select loja_id, status, valor_total, recebimento_pendente into p from pedidos where id = p_id for update;
  if not found or not coalesce(is_admin_da_loja(p.loja_id), false) then raise exception 'Acesso negado.'; end if;
  if not p.recebimento_pendente then return true; end if;
  if p.status = 'cancelado' then raise exception 'Este pedido foi cancelado.'; end if;
  if p.status = 'recebido' then raise exception 'Aceite o pedido antes de registrar o recebimento.'; end if;
  if p_forma is null or not (p_forma = any (array['dinheiro','debito_entrega','credito_entrega','vr_alelo','va_alelo','vr_pluxee','va_pluxee','ticket'])) then raise exception 'Forma de pagamento inválida.'; end if;
  update pedidos set recebimento_pendente = false, pago_em = now(), pagamento_metodo = p_forma, atualizado_em = now() where id = p_id;

  -- o caixa só conhece dinheiro e maquininha; vale fica nos relatórios
  v_forma := case p_forma when 'dinheiro' then 'dinheiro' when 'debito_entrega' then 'debito' when 'credito_entrega' then 'credito' end;
  if v_forma is null then return true; end if;
  select id into s from caixa_sessoes where loja_id = p.loja_id and fechado_em is null for update;
  if s is not null then
    insert into caixa_movimentos (loja_id, sessao_id, tipo, forma, valor, pedido_id, criado_por)
    values (p.loja_id, s, 'venda', v_forma, p.valor_total, p_id, auth.uid());
  end if;
  return s is not null;
end $$;

revoke all on function pedido_confirmar_na_entrega(uuid, text, numeric), pedido_registrar_recebimento(uuid, text), _guarda_recebimento(), _na_entrega_recusado() from public, anon, authenticated;
grant execute on function pedido_confirmar_na_entrega(uuid, text, numeric) to service_role;
grant execute on function pedido_registrar_recebimento(uuid, text) to authenticated, service_role;

create or replace view public.vw_pedidos_admin with (security_invoker = true) as
  select id, cliente_id, status, valor_total, pagamento_gateway, pagamento_metodo, pagamento_referencia, criado_em, atualizado_em, loja_id,
    pronto_estimado_em, origem, origem_pedido_id, origem_codigo, cliente_nome_externo, cliente_celular_externo, origem_dados, tipo_entrega,
    endereco_entrega, distancia_km, taxa_entrega, entrega_status, entrega_dados, pronto_em, saiu_em, concluido_em, integracao_id, origem_nome,
    canal, cupom_desconto, numero, recebimento_pendente, troco_para
  from pedidos where status <> 'aguardando_pagamento';
