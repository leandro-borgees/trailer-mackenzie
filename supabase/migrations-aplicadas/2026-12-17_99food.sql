-- Integração 99Food: origem nova em pedidos, provedor novo nas integrações, registro dos webhooks
-- e as duas RPCs (só service_role) que gravam pedido e status vindos de lá.
-- APLICAR antes de publicar o código. Só acrescenta; não mexe nas funções do iFood.

do $$
declare c record;
begin
  for c in
    select conrelid::regclass as tabela, conname from pg_constraint
    where contype = 'c' and (
      (conrelid = 'public.pedidos'::regclass and pg_get_constraintdef(oid) ilike '%origem%ifood%' and conname like '%origem_check%')
      or (conrelid in ('public.loja_integracoes'::regclass, 'public.loja_integracoes_secretas'::regclass) and pg_get_constraintdef(oid) ilike '%provedor%')
    )
  loop
    execute format('alter table %s drop constraint %I', c.tabela, c.conname);
  end loop;
end $$;

alter table public.pedidos add constraint pedidos_origem_check check (origem in ('proprio', 'ifood', '99food', 'keeta'));
alter table public.loja_integracoes add constraint loja_integracoes_provedor_check check (provedor in ('ifood', '99food'));
alter table public.loja_integracoes_secretas add constraint loja_integracoes_secretas_provedor_check check (provedor in ('ifood', '99food'));

create table if not exists public.food99_eventos (
  id uuid primary key default gen_random_uuid(),
  hash text not null unique,
  loja_id uuid references public.lojas(id),
  tipo text,
  corpo text not null,
  recebido_em timestamptz not null default now(),
  processado_em timestamptz
);
alter table public.food99_eventos enable row level security;
revoke all on public.food99_eventos from anon, authenticated;

create or replace function public.food99_registrar_pedido(p_loja_id uuid, p_pedido jsonb, p_status text)
returns uuid
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_id uuid;
  v_tempo int;
  v_item jsonb;
  v_origem_id text := p_pedido->>'origem_pedido_id';
begin
  if p_status not in ('recebido', 'em_preparo') then
    raise exception 'Status inválido: %', p_status;
  end if;
  if coalesce(v_origem_id, '') = '' then
    raise exception 'Pedido sem id de origem';
  end if;

  select tempo_preparo_minutos into v_tempo from loja_config where loja_id = p_loja_id;

  insert into pedidos (
    loja_id, cliente_id, status, valor_total, pagamento_gateway, origem,
    origem_pedido_id, origem_codigo, cliente_nome_externo, cliente_celular_externo,
    origem_dados, pronto_estimado_em, criado_em
  ) values (
    p_loja_id, null, p_status, coalesce((p_pedido->>'valor_total')::numeric, 0), '99food', '99food',
    v_origem_id, p_pedido->>'codigo', p_pedido->>'nome', p_pedido->>'celular',
    p_pedido->'dados',
    case when p_status = 'em_preparo' then now() + make_interval(mins => coalesce(v_tempo, 20)) end,
    coalesce((p_pedido->>'criado_em')::timestamptz, now())
  )
  on conflict (loja_id, origem, origem_pedido_id) where origem_pedido_id is not null do nothing
  returning id into v_id;

  if v_id is null then
    select id into v_id from pedidos
      where loja_id = p_loja_id and origem = '99food' and origem_pedido_id = v_origem_id;
    return v_id;
  end if;

  for v_item in select * from jsonb_array_elements(coalesce(p_pedido->'itens', '[]'::jsonb)) loop
    insert into pedido_itens (pedido_id, produto_id, nome_produto_no_momento, quantidade, preco_no_momento, observacoes, opcoes)
    values (
      v_id,
      (select id from produtos where loja_id = p_loja_id and id::text = lower(v_item->>'produto_id')),
      v_item->>'nome', greatest((v_item->>'quantidade')::int, 1),
      coalesce((v_item->>'preco_unitario')::numeric, 0), nullif(v_item->>'observacoes', ''),
      case when jsonb_typeof(v_item->'opcoes') = 'array' and jsonb_array_length(v_item->'opcoes') > 0 then v_item->'opcoes' end
    );
  end loop;

  return v_id;
end;
$$;

-- Status vindo de webhook. Não desfaz pedido encerrado nem volta um pronto pra preparo.
create or replace function public.food99_atualizar_status(p_loja_id uuid, p_origem_pedido_id text, p_status text, p_cancelamento jsonb default null)
returns boolean
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_atual text;
  v_id uuid;
  v_tempo int;
begin
  if p_status not in ('em_preparo', 'finalizado', 'retirado', 'cancelado') then
    raise exception 'Status inválido: %', p_status;
  end if;

  select id, status into v_id, v_atual from pedidos
    where loja_id = p_loja_id and origem = '99food' and origem_pedido_id = p_origem_pedido_id
    for update;
  if v_id is null then
    return false;
  end if;

  if p_cancelamento is not null and p_status = 'cancelado' then
    update pedidos set origem_dados = coalesce(origem_dados, '{}'::jsonb) || jsonb_build_object('cancelamento', coalesce(origem_dados->'cancelamento', '{}'::jsonb) || p_cancelamento) where id = v_id;
  end if;

  if v_atual in ('retirado', 'cancelado') or v_atual = p_status then
    return false;
  end if;
  if p_status = 'em_preparo' and v_atual <> 'recebido' then
    return false;
  end if;

  select tempo_preparo_minutos into v_tempo from loja_config where loja_id = p_loja_id;
  update pedidos
  set status = p_status,
      pronto_estimado_em = case when p_status = 'em_preparo' then now() + make_interval(mins => coalesce(v_tempo, 20)) else pronto_estimado_em end,
      atualizado_em = now()
  where id = v_id;
  return true;
end;
$$;

revoke all on function public.food99_registrar_pedido(uuid, jsonb, text) from public, anon, authenticated;
revoke all on function public.food99_atualizar_status(uuid, text, text, jsonb) from public, anon, authenticated;
grant execute on function public.food99_registrar_pedido(uuid, jsonb, text) to service_role;
grant execute on function public.food99_atualizar_status(uuid, text, text, jsonb) to service_role;

alter table public.eventos_saude drop constraint if exists eventos_saude_tipo_check;
alter table public.eventos_saude add constraint eventos_saude_tipo_check
  check (tipo in ('cobranca', 'webhook_pagamento', 'ifood_polling', '99food_webhook'));
