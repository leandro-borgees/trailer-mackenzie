-- INTEGRAÇÃO iFOOD (fase 2): pedidos do iFood entram em `pedidos`.
-- Só relaxa/adiciona: pedidos existentes não mudam (origem = 'proprio').

-- PEDIDOS -----------------------------------------------------------------
alter table pedidos alter column cliente_id drop not null;

alter table pedidos
  add column origem text not null default 'proprio' check (origem in ('proprio', 'ifood')),
  add column origem_pedido_id text,          -- id do pedido no iFood
  add column origem_codigo text,             -- código curto exibido (displayId)
  add column cliente_nome_externo text,
  add column cliente_celular_externo text,
  add column origem_dados jsonb;             -- tipo (entrega/retirada), endereço, pagamento, obs, taxas

alter table pedidos add constraint pedidos_cliente_conforme_origem
  check (origem <> 'proprio' or cliente_id is not null);

create unique index uq_pedidos_origem on pedidos (loja_id, origem, origem_pedido_id)
  where origem_pedido_id is not null;

-- ITENS: o item do iFood pode não casar com um produto nosso
alter table pedido_itens alter column produto_id drop not null;
alter table pedido_itens add column opcoes jsonb;   -- complementos [{nome, quantidade, preco}]

-- TRIGGER: pedido de fora não vira transação de gateway nem "cliente da loja"
-- (transacoes.cliente_id e clientes_loja.cliente_id são not null).
create or replace function sincroniza_cliente_e_transacao_pedido()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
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
end;
$function$;

-- VIEW do admin: colunas novas no fim (create or replace exige isso)
create or replace view vw_pedidos_admin
with (security_invoker = true) as
select id, cliente_id, status, valor_total, pagamento_gateway, pagamento_metodo,
       pagamento_referencia, criado_em, atualizado_em, loja_id, pronto_estimado_em,
       origem, origem_pedido_id, origem_codigo, cliente_nome_externo,
       cliente_celular_externo, origem_dados
from pedidos
where status <> 'aguardando_pagamento';

-- LOG DE EVENTOS do iFood: idempotência + depuração. Guarda o JSON do pedido
-- (tem dados do cliente): só o admin da loja lê.
create table ifood_eventos (
  id text primary key,                       -- id do evento no iFood
  loja_id uuid not null references lojas(id),
  pedido_origem_id text,
  codigo text not null,
  evento_json jsonb,
  pedido_json jsonb,
  processado_em timestamptz,
  erro text,
  recebido_em timestamptz not null default now()
);

create index idx_ifood_eventos_loja on ifood_eventos (loja_id, recebido_em desc);

alter table ifood_eventos enable row level security;
create policy "ifood_eventos: admin da loja le" on ifood_eventos
  for select using (is_admin_da_loja(loja_id));

-- RPC: registra um pedido do iFood (idempotente). Só service role.
-- p_itens: [{ "nome", "quantidade", "preco_unitario", "observacoes", "opcoes" }]
create or replace function ifood_registrar_pedido(
  p_loja_id uuid,
  p_origem_pedido_id text,
  p_codigo text,
  p_valor_total numeric,
  p_nome text,
  p_celular text,
  p_dados jsonb,
  p_itens jsonb,
  p_criado_em timestamptz default now(),
  p_status text default 'em_preparo'
)
returns uuid
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_id uuid;
  v_tempo int;
  v_item jsonb;
begin
  if p_status not in ('em_preparo', 'finalizado', 'retirado', 'cancelado') then
    raise exception 'Status inválido: %', p_status;
  end if;

  select tempo_preparo_minutos into v_tempo from loja_config where loja_id = p_loja_id;

  insert into pedidos (
    loja_id, cliente_id, status, valor_total, pagamento_gateway, origem,
    origem_pedido_id, origem_codigo, cliente_nome_externo, cliente_celular_externo,
    origem_dados, pronto_estimado_em, criado_em
  ) values (
    p_loja_id, null, p_status, p_valor_total, 'ifood', 'ifood',
    p_origem_pedido_id, p_codigo, p_nome, p_celular,
    p_dados,
    case when p_status = 'em_preparo' then now() + make_interval(mins => coalesce(v_tempo, 20)) end,
    coalesce(p_criado_em, now())
  )
  on conflict (loja_id, origem, origem_pedido_id) where origem_pedido_id is not null do nothing
  returning id into v_id;

  if v_id is null then
    select id into v_id from pedidos
      where loja_id = p_loja_id and origem = 'ifood' and origem_pedido_id = p_origem_pedido_id;
    return v_id;
  end if;

  for v_item in select * from jsonb_array_elements(coalesce(p_itens, '[]'::jsonb)) loop
    insert into pedido_itens (pedido_id, produto_id, nome_produto_no_momento, quantidade, preco_no_momento, observacoes, opcoes)
    values (
      v_id, null, v_item->>'nome', greatest((v_item->>'quantidade')::int, 1),
      coalesce((v_item->>'preco_unitario')::numeric, 0), nullif(v_item->>'observacoes', ''),
      case when jsonb_typeof(v_item->'opcoes') = 'array' and jsonb_array_length(v_item->'opcoes') > 0 then v_item->'opcoes' end
    );
  end loop;

  return v_id;
end;
$$;

-- RPC: atualiza o status de um pedido do iFood vindo de evento. Nunca
-- "desfaz" um pedido já retirado/cancelado nem volta um pronto pra preparo.
create or replace function ifood_atualizar_status(p_loja_id uuid, p_origem_pedido_id text, p_status text)
returns boolean
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_atual text;
  v_id uuid;
begin
  if p_status not in ('em_preparo', 'finalizado', 'retirado', 'cancelado') then
    raise exception 'Status inválido: %', p_status;
  end if;

  select id, status into v_id, v_atual from pedidos
    where loja_id = p_loja_id and origem = 'ifood' and origem_pedido_id = p_origem_pedido_id;
  if v_id is null or v_atual in ('retirado', 'cancelado') or v_atual = p_status then
    return false;
  end if;
  if p_status = 'em_preparo' and v_atual <> 'recebido' then
    return false;
  end if;
  if p_status = 'finalizado' and v_atual = 'finalizado' then
    return false;
  end if;

  update pedidos set status = p_status, atualizado_em = now() where id = v_id;
  return true;
end;
$$;

revoke execute on function ifood_registrar_pedido(uuid, text, text, numeric, text, text, jsonb, jsonb, timestamptz, text) from public, anon, authenticated;
revoke execute on function ifood_atualizar_status(uuid, text, text) from public, anon, authenticated;
grant execute on function ifood_registrar_pedido(uuid, text, text, numeric, text, text, jsonb, jsonb, timestamptz, text) to service_role;
grant execute on function ifood_atualizar_status(uuid, text, text) to service_role;
