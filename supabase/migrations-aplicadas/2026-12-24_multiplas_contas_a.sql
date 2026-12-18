-- VÁRIAS CONTAS (iFood/99Food) NA MESMA LOJA, ETAPA A (aditiva). NÃO APLICADA.
--
-- Ordem de implantação (detalhe em docs/plano-multiplas-contas.md):
--   1. Aplicar ESTA migration (só acrescenta; o código atual continua funcionando).
--   2. Publicar o código novo (tudo passa a endereçar a conexão pelo id).
--   3. Só então aplicar 2026-12-24_multiplas_contas_b.sql (libera a 2ª conta e o botão "Adicionar outra loja").
-- Voltar atrás: _rollback_2026-12-24_multiplas_contas_a.sql (só enquanto a etapa B não foi aplicada).
--
-- Modelo:
--   integracao_autorizacoes    = um login/token (iFood: um token pode enxergar várias lojas; 99Food: um token por loja).
--   integracao_sessoes         = um fluxo "Adicionar loja" em andamento (código de vínculo etc.). Vários ao mesmo tempo.
--   loja_integracoes           = UMA loja externa (a conexão). O `id` dela é a identidade estável.
--   pedidos.integracao_id      = de qual conexão veio o pedido (nulo = origem não comprovada).

-- 1) AUTORIZAÇÕES E SESSÕES (só service_role: guardam token) ----------------------------------------
create table public.integracao_autorizacoes (
  id uuid primary key default gen_random_uuid(),
  loja_id uuid not null references public.lojas(id),
  provedor text not null check (provedor in ('ifood', '99food')),
  access_token text,
  refresh_token text,
  token_expira_em timestamptz,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create index idx_integracao_autorizacoes_loja on public.integracao_autorizacoes (loja_id, provedor);
alter table public.integracao_autorizacoes enable row level security;
revoke all on public.integracao_autorizacoes from public, anon, authenticated;
grant all on public.integracao_autorizacoes to service_role;

create table public.integracao_sessoes (
  id uuid primary key default gen_random_uuid(),
  loja_id uuid not null references public.lojas(id),
  provedor text not null check (provedor in ('ifood', '99food')),
  criado_por uuid,
  user_code text,
  authorization_code_verifier text,
  expira_em timestamptz,
  -- conexão que está sendo REAUTORIZADA (nulo = fluxo de conexão nova)
  conexao_id uuid references public.loja_integracoes(id) on delete cascade,
  autorizacao_id uuid references public.integracao_autorizacoes(id) on delete set null,
  merchants_pendentes jsonb,
  criado_em timestamptz not null default now()
);
create index idx_integracao_sessoes_loja on public.integracao_sessoes (loja_id, provedor);
alter table public.integracao_sessoes enable row level security;
revoke all on public.integracao_sessoes from public, anon, authenticated;
grant all on public.integracao_sessoes to service_role;

-- 2) CONEXÕES ------------------------------------------------------------------------------------
alter table public.loja_integracoes
  add column autorizacao_id uuid references public.integracao_autorizacoes(id),
  -- 99Food: id da loja no contrato com o app (texto). Conexão legada = id da loja; conexão nova = o próprio id da conexão.
  add column app_shop_id text,
  -- nome curto que aparece em Pedidos quando o canal tem 2+ contas
  add column nome_curto text;

create unique index uq_loja_integracoes_app_shop on public.loja_integracoes (provedor, app_shop_id) where app_shop_id is not null;
create index idx_loja_integracoes_autorizacao on public.loja_integracoes (autorizacao_id);

-- Autorizações das conexões atuais: copia os tokens (a tabela antiga fica intacta até a etapa B).
with novas as (
  insert into public.integracao_autorizacoes (loja_id, provedor, access_token, refresh_token, token_expira_em)
  select loja_id, provedor, access_token, refresh_token, token_expira_em
  from public.loja_integracoes_secretas
  where access_token is not null
  returning id, loja_id, provedor
)
update public.loja_integracoes i
   set autorizacao_id = n.id
  from novas n
 where n.loja_id = i.loja_id and n.provedor = i.provedor;

-- Contrato legado da 99Food: app_shop_id = id da loja. Vínculo explícito, preservado.
update public.loja_integracoes set app_shop_id = loja_id::text where provedor = '99food' and app_shop_id is null;

-- 3) PEDIDOS, EVENTOS E DISPUTAS GUARDAM A CONEXÃO -----------------------------------------------
alter table public.pedidos
  add column integracao_id uuid references public.loja_integracoes(id),
  -- nome da conta no momento do pedido (histórico, caso a conexão seja renomeada/desfeita)
  add column origem_nome text;
create index idx_pedidos_integracao on public.pedidos (integracao_id) where integracao_id is not null;

alter table public.ifood_eventos add column integracao_id uuid references public.loja_integracoes(id);
alter table public.food99_eventos add column integracao_id uuid references public.loja_integracoes(id);
alter table public.ifood_disputas add column integracao_id uuid references public.loja_integracoes(id);

-- Preenche SÓ o que é comprovado.
-- iFood: o evento traz o merchantId; vale quando todos os eventos do pedido apontam pra mesma loja do iFood
-- e essa loja é uma conexão da mesma loja operacional.
update public.ifood_eventos e
   set integracao_id = i.id
  from public.loja_integracoes i
 where e.integracao_id is null
   and i.provedor = 'ifood' and i.loja_id = e.loja_id
   and i.merchant_id is not null and i.merchant_id = e.evento_json->>'merchantId';

update public.pedidos p
   set integracao_id = x.integracao_id
  from (
    select pedido_origem_id, loja_id, min(integracao_id::text)::uuid as integracao_id
      from public.ifood_eventos
     where integracao_id is not null and pedido_origem_id is not null
     group by pedido_origem_id, loja_id
    having count(distinct integracao_id) = 1
  ) x
 where p.origem = 'ifood' and p.integracao_id is null
   and p.loja_id = x.loja_id and p.origem_pedido_id = x.pedido_origem_id;

-- 99Food: o webhook guarda o corpo cru; o app_shop_id dele prova a conexão. Se algum corpo for ilegível, só avisa.
do $$
begin
  update public.food99_eventos e
     set integracao_id = i.id
    from public.loja_integracoes i
   where e.integracao_id is null and i.provedor = '99food'
     and i.app_shop_id = (e.corpo::jsonb ->> 'app_shop_id');

  update public.pedidos p
     set integracao_id = ev.integracao_id
    from (
      select e.integracao_id, e.corpo::jsonb -> 'data' ->> 'order_id' as order_id
        from public.food99_eventos e
       where e.tipo = 'orderNew' and e.integracao_id is not null
    ) ev
   where p.origem = '99food' and p.integracao_id is null and p.origem_pedido_id = ev.order_id;
exception when others then
  raise notice 'backfill 99Food ignorado: %', sqlerrm;
end $$;

update public.ifood_disputas d
   set integracao_id = p.integracao_id
  from public.pedidos p
 where d.pedido_id = p.id and d.integracao_id is null and p.integracao_id is not null;

update public.pedidos p
   set origem_nome = coalesce(i.nome_curto, i.merchant_nome)
  from public.loja_integracoes i
 where p.integracao_id = i.id and p.origem_nome is null;

-- A view do painel lista as colunas à mão: acrescenta as novas no FIM (mantém security_invoker).
create or replace view public.vw_pedidos_admin as
 select id, cliente_id, status, valor_total, pagamento_gateway, pagamento_metodo, pagamento_referencia,
        criado_em, atualizado_em, loja_id, pronto_estimado_em, origem, origem_pedido_id, origem_codigo,
        cliente_nome_externo, cliente_celular_externo, origem_dados, tipo_entrega, endereco_entrega,
        distancia_km, taxa_entrega, entrega_status, entrega_dados, pronto_em, saiu_em, concluido_em,
        integracao_id, origem_nome
   from public.pedidos
  where status <> 'aguardando_pagamento'::text;

-- 4) VÍNCULO DE PRODUTO POR CONEXÃO (o id do item é do marketplace/conta, não da loja) ---------------
create table public.produto_vinculos_externos (
  id uuid primary key default gen_random_uuid(),
  loja_id uuid not null references public.lojas(id),
  integracao_id uuid not null references public.loja_integracoes(id),
  item_externo_id text not null,
  produto_id uuid not null references public.produtos(id) on delete cascade,
  criado_em timestamptz not null default now(),
  unique (integracao_id, item_externo_id)
);
create index idx_produto_vinculos_produto on public.produto_vinculos_externos (produto_id);
create index idx_produto_vinculos_loja on public.produto_vinculos_externos (loja_id);
alter table public.produto_vinculos_externos enable row level security;
create policy "produto_vinculos_externos: admin da loja le" on public.produto_vinculos_externos
  for select using (public.is_admin_da_loja(loja_id));
revoke all on public.produto_vinculos_externos from public, anon, authenticated;
grant select on public.produto_vinculos_externos to authenticated;
grant all on public.produto_vinculos_externos to service_role;

-- Vínculos atuais: só quando a loja tem UMA conexão iFood com merchant (então o item só pode ser dela).
insert into public.produto_vinculos_externos (loja_id, integracao_id, item_externo_id, produto_id)
select p.loja_id, c.id, p.ifood_item_id, p.id
  from public.produtos p
  join (
    select loja_id, min(id::text)::uuid as id
      from public.loja_integracoes
     where provedor = 'ifood' and merchant_id is not null
     group by loja_id
    having count(*) = 1
  ) c on c.loja_id = p.loja_id
 where p.ifood_item_id is not null
on conflict do nothing;

-- Produto de pedido externo: primeiro o vínculo DA CONEXÃO do pedido. Sem vínculo, só cai na coluna antiga
-- (produtos.ifood_item_id) quando a loja tem UMA conta desse canal (então o id só pode ser dela: é o que o
-- importador de cardápio grava). Com 2+ contas, item sem vínculo NÃO baixa estoque e vira pendência.
create or replace function public._item_externo_produto(p_pedido_id uuid, p_loja_id uuid, p_item_externo_id text)
returns uuid
language sql
stable
security definer
set search_path to 'public'
as $$
  select coalesce(
    case when pd.integracao_id is not null then
      (select v.produto_id from produto_vinculos_externos v where v.integracao_id = pd.integracao_id and v.item_externo_id = p_item_externo_id)
    end,
    case when pd.origem = 'ifood'
          and (pd.integracao_id is null
               or (select count(*) from loja_integracoes c where c.loja_id = p_loja_id and c.provedor = 'ifood') = 1)
      then (select p.id from produtos p where p.loja_id = p_loja_id and p.ifood_item_id = p_item_externo_id)
    end
  )
  from pedidos pd
  where pd.id = p_pedido_id and p_item_externo_id is not null
$$;
revoke all on function public._item_externo_produto(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public._item_externo_produto(uuid, uuid, text) to service_role;

create or replace function public._estoque_baixar_externo(p_pedido_id uuid, p_loja_id uuid)
returns void
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  r record;
begin
  for r in
    select x.produto_id, sum(x.quantidade)::int as qtd
    from (
      select _item_externo_produto(i.pedido_id, p_loja_id, i.origem_item_id) as produto_id, i.quantidade
      from pedido_itens i
      where i.pedido_id = p_pedido_id and i.origem_item_id is not null
    ) x
    where x.produto_id is not null
    group by x.produto_id order by x.produto_id
  loop
    perform _estoque_baixar(p_pedido_id, p_loja_id, r.produto_id, r.qtd);
  end loop;

  perform _insumos_baixar_externo(p_pedido_id, p_loja_id);
  if exists (select 1 from estoque_produtos where loja_id = p_loja_id and ativo) or exists (select 1 from produto_ficha where loja_id = p_loja_id and ativa) then
    insert into estoque_sem_vinculo (loja_id, pedido_id, pedido_item_id, nome, quantidade)
    select p_loja_id, p_pedido_id, i.id, i.nome_produto_no_momento, i.quantidade
    from pedido_itens i
    where i.pedido_id = p_pedido_id
      and _item_externo_produto(i.pedido_id, p_loja_id, i.origem_item_id) is null
    on conflict (pedido_item_id) do nothing;
  end if;
end;
$function$;

create or replace function public._insumos_baixar_externo(p_pedido_id uuid, p_loja_id uuid)
returns void
language plpgsql
security definer
set search_path to 'public'
as $function$
begin
  insert into pedido_item_insumos (pedido_item_id, ingrediente_id, pedido_id, loja_id, quantidade, custo_unitario, expira_em)
  select i.id, l.ingrediente_id, p_pedido_id, p_loja_id, l.quantidade * i.quantidade, g.custo, now()
  from pedido_itens i
  join produtos p on p.id = _item_externo_produto(i.pedido_id, p_loja_id, i.origem_item_id)
  join produto_ficha f on f.produto_id = p.id and f.ativa
  join ficha_linhas l on l.produto_id = p.id and l.opcao_id is null and l.tamanho_id is null
  join ingredientes g on g.id = l.ingrediente_id
  where i.pedido_id = p_pedido_id
    and not exists (select 1 from ficha_linhas t where t.produto_id = p.id and t.tamanho_id is not null)
  on conflict do nothing;

  insert into estoque_sem_vinculo (loja_id, pedido_id, pedido_item_id, nome, quantidade)
  select p_loja_id, p_pedido_id, i.id, i.nome_produto_no_momento || ' (conferir ingredientes de tamanho ou adicional)', i.quantidade
  from pedido_itens i
  join produtos p on p.id = _item_externo_produto(i.pedido_id, p_loja_id, i.origem_item_id)
  join produto_ficha f on f.produto_id = p.id and f.ativa
  where i.pedido_id = p_pedido_id
    and (exists (select 1 from ficha_linhas t where t.produto_id = p.id and t.tamanho_id is not null)
         or (i.opcoes is not null and exists (select 1 from ficha_linhas t where t.produto_id = p.id and t.opcao_id is not null)))
  on conflict (pedido_item_id) do nothing;

  perform _insumos_baixar(p_pedido_id, p_loja_id);
end $function$;

-- 5) RPCs DO SERVIDOR: aceitam a conexão (parâmetro novo, no fim, com padrão: o código antigo segue chamando igual)
drop function public.ifood_registrar_pedido(uuid, text, text, numeric, text, text, jsonb, jsonb, timestamptz, text);
create function public.ifood_registrar_pedido(
  p_loja_id uuid, p_origem_pedido_id text, p_codigo text, p_valor_total numeric, p_nome text, p_celular text,
  p_dados jsonb, p_itens jsonb, p_criado_em timestamptz default now(), p_status text default 'em_preparo',
  p_integracao_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_id uuid;
  v_tempo int;
  v_item jsonb;
  v_nome text;
begin
  if p_status not in ('em_preparo', 'finalizado', 'retirado', 'cancelado') then
    raise exception 'Status inválido: %', p_status;
  end if;

  if p_integracao_id is not null then
    select coalesce(nome_curto, merchant_nome) into v_nome from loja_integracoes
      where id = p_integracao_id and loja_id = p_loja_id and provedor = 'ifood';
    if not found then
      raise exception 'Conexão % não pertence a esta loja.', p_integracao_id;
    end if;
  end if;

  select tempo_preparo_minutos into v_tempo from loja_config where loja_id = p_loja_id;

  insert into pedidos (
    loja_id, cliente_id, status, valor_total, pagamento_gateway, origem,
    origem_pedido_id, origem_codigo, cliente_nome_externo, cliente_celular_externo,
    origem_dados, pronto_estimado_em, criado_em, integracao_id, origem_nome
  ) values (
    p_loja_id, null, p_status, p_valor_total, 'ifood', 'ifood',
    p_origem_pedido_id, p_codigo, p_nome, p_celular,
    p_dados,
    case when p_status = 'em_preparo' then now() + make_interval(mins => coalesce(v_tempo, 20)) end,
    coalesce(p_criado_em, now()), p_integracao_id, v_nome
  )
  on conflict (loja_id, origem, origem_pedido_id) where origem_pedido_id is not null do nothing
  returning id into v_id;

  if v_id is null then
    select id into v_id from pedidos
      where loja_id = p_loja_id and origem = 'ifood' and origem_pedido_id = p_origem_pedido_id;
    return v_id;
  end if;

  for v_item in select * from jsonb_array_elements(coalesce(p_itens, '[]'::jsonb)) loop
    insert into pedido_itens (pedido_id, produto_id, nome_produto_no_momento, quantidade, preco_no_momento, observacoes, opcoes, origem_item_id)
    values (
      v_id, null, v_item->>'nome', greatest((v_item->>'quantidade')::int, 1),
      coalesce((v_item->>'preco_unitario')::numeric, 0), nullif(v_item->>'observacoes', ''),
      case when jsonb_typeof(v_item->'opcoes') = 'array' and jsonb_array_length(v_item->'opcoes') > 0 then v_item->'opcoes' end,
      nullif(v_item->>'item_id', '')
    );
  end loop;

  if p_status <> 'cancelado' then
    begin
      perform _estoque_baixar_externo(v_id, p_loja_id);
    exception when others then
      raise warning 'estoque: falha na baixa do pedido iFood %: %', v_id, sqlerrm;
    end;
  end if;

  return v_id;
end;
$function$;

drop function public.food99_registrar_pedido(uuid, jsonb, text);
create function public.food99_registrar_pedido(p_loja_id uuid, p_pedido jsonb, p_status text, p_integracao_id uuid default null)
returns uuid
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_id uuid; v_tempo int; v_item jsonb; v_origem_id text := p_pedido->>'origem_pedido_id'; v_nome text;
begin
  if p_status not in ('recebido', 'em_preparo') then raise exception 'Status inválido: %', p_status; end if;
  if coalesce(v_origem_id, '') = '' then raise exception 'Pedido sem id de origem'; end if;
  if p_integracao_id is not null then
    select coalesce(nome_curto, merchant_nome) into v_nome from loja_integracoes
      where id = p_integracao_id and loja_id = p_loja_id and provedor = '99food';
    if not found then raise exception 'Conexão % não pertence a esta loja.', p_integracao_id; end if;
  end if;
  select tempo_preparo_minutos into v_tempo from loja_config where loja_id = p_loja_id;
  insert into pedidos (loja_id, cliente_id, status, valor_total, pagamento_gateway, origem, origem_pedido_id, origem_codigo, cliente_nome_externo, cliente_celular_externo, origem_dados, pronto_estimado_em, criado_em, integracao_id, origem_nome)
  values (p_loja_id, null, p_status, coalesce((p_pedido->>'valor_total')::numeric, 0), '99food', '99food', v_origem_id, p_pedido->>'codigo', p_pedido->>'nome', p_pedido->>'celular', p_pedido->'dados',
    case when p_status = 'em_preparo' then now() + make_interval(mins => coalesce(v_tempo, 20)) end, coalesce((p_pedido->>'criado_em')::timestamptz, now()), p_integracao_id, v_nome)
  on conflict (loja_id, origem, origem_pedido_id) where origem_pedido_id is not null do nothing
  returning id into v_id;
  if v_id is null then
    select id into v_id from pedidos where loja_id = p_loja_id and origem = '99food' and origem_pedido_id = v_origem_id;
    return v_id;
  end if;
  for v_item in select * from jsonb_array_elements(coalesce(p_pedido->'itens', '[]'::jsonb)) loop
    insert into pedido_itens (pedido_id, produto_id, nome_produto_no_momento, quantidade, preco_no_momento, observacoes, opcoes)
    values (v_id, (select id from produtos where loja_id = p_loja_id and id::text = lower(v_item->>'produto_id')),
      v_item->>'nome', greatest((v_item->>'quantidade')::int, 1), coalesce((v_item->>'preco_unitario')::numeric, 0), nullif(v_item->>'observacoes', ''),
      case when jsonb_typeof(v_item->'opcoes') = 'array' and jsonb_array_length(v_item->'opcoes') > 0 then v_item->'opcoes' end);
  end loop;
  return v_id;
end; $function$;

-- Status: com a conexão informada, não mexe em pedido de OUTRA conta (pedido legado sem conexão comprovada ainda aceita).
drop function public.ifood_atualizar_status(uuid, text, text);
create function public.ifood_atualizar_status(p_loja_id uuid, p_origem_pedido_id text, p_status text, p_integracao_id uuid default null)
returns boolean
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_atual text;
  v_id uuid;
begin
  if p_status not in ('em_preparo', 'finalizado', 'retirado', 'cancelado') then
    raise exception 'Status inválido: %', p_status;
  end if;

  select id, status into v_id, v_atual from pedidos
    where loja_id = p_loja_id and origem = 'ifood' and origem_pedido_id = p_origem_pedido_id
      and (p_integracao_id is null or integracao_id is null or integracao_id = p_integracao_id);
  if v_id is null or v_atual in ('retirado', 'cancelado') or v_atual = p_status then
    return false;
  end if;
  if p_status = 'em_preparo' and v_atual <> 'recebido' then
    return false;
  end if;

  update pedidos set status = p_status, atualizado_em = now() where id = v_id;
  return true;
end;
$function$;

drop function public.ifood_registrar_saida(uuid, text, timestamptz);
create function public.ifood_registrar_saida(p_loja_id uuid, p_origem_pedido_id text, p_quando timestamptz, p_integracao_id uuid default null)
returns boolean
language plpgsql
security definer
set search_path to 'public'
as $function$
begin
  update pedidos
     set saiu_em = coalesce(p_quando, now()),
         entrega_status = case when origem_dados->>'entregue_por' = 'MERCHANT' then 'a_caminho' else entrega_status end,
         atualizado_em = now()
   where loja_id = p_loja_id and origem = 'ifood' and origem_pedido_id = p_origem_pedido_id
     and (p_integracao_id is null or integracao_id is null or integracao_id = p_integracao_id)
     and origem_dados->>'tipo' = 'entrega' and status = 'finalizado' and saiu_em is null;
  return found;
end;
$function$;

drop function public.food99_atualizar_status(uuid, text, text, jsonb);
create function public.food99_atualizar_status(p_loja_id uuid, p_origem_pedido_id text, p_status text, p_cancelamento jsonb default null, p_integracao_id uuid default null)
returns boolean
language plpgsql
security definer
set search_path to 'public'
as $function$
declare v_atual text; v_id uuid; v_tempo int;
begin
  if p_status not in ('em_preparo', 'finalizado', 'retirado', 'cancelado') then raise exception 'Status inválido: %', p_status; end if;
  select id, status into v_id, v_atual from pedidos
    where loja_id = p_loja_id and origem = '99food' and origem_pedido_id = p_origem_pedido_id
      and (p_integracao_id is null or integracao_id is null or integracao_id = p_integracao_id)
    for update;
  if v_id is null then return false; end if;
  if p_cancelamento is not null and p_status = 'cancelado' then
    update pedidos set origem_dados = coalesce(origem_dados, '{}'::jsonb) || jsonb_build_object('cancelamento', coalesce(origem_dados->'cancelamento', '{}'::jsonb) || p_cancelamento) where id = v_id;
  end if;
  if v_atual in ('retirado', 'cancelado') or v_atual = p_status then return false; end if;
  if p_status = 'em_preparo' and v_atual <> 'recebido' then return false; end if;
  select tempo_preparo_minutos into v_tempo from loja_config where loja_id = p_loja_id;
  update pedidos set status = p_status,
      pronto_estimado_em = case when p_status = 'em_preparo' then now() + make_interval(mins => coalesce(v_tempo, 20)) else pronto_estimado_em end,
      atualizado_em = now() where id = v_id;
  return true;
end; $function$;

drop function public.ifood_registrar_disputa(uuid, text, text, text, text, text, timestamptz, text, jsonb);
create function public.ifood_registrar_disputa(
  p_loja_id uuid, p_disputa_id text, p_pedido_origem_id text, p_acao text, p_tipo text, p_mensagem text,
  p_expira_em timestamptz, p_acao_timeout text, p_alternativas jsonb, p_integracao_id uuid default null
)
returns text
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_pedido_id uuid;
  v_integracao uuid := p_integracao_id;
begin
  select id, coalesce(v_integracao, integracao_id) into v_pedido_id, v_integracao from pedidos
    where loja_id = p_loja_id and origem = 'ifood' and origem_pedido_id = p_pedido_origem_id
      and (p_integracao_id is null or integracao_id is null or integracao_id = p_integracao_id);

  insert into ifood_disputas (id, loja_id, pedido_id, pedido_origem_id, acao, tipo, mensagem, expira_em, acao_timeout, alternativas, integracao_id)
  values (p_disputa_id, p_loja_id, v_pedido_id, p_pedido_origem_id, p_acao, p_tipo, p_mensagem, p_expira_em, p_acao_timeout, p_alternativas, v_integracao)
  on conflict (id) do nothing;

  return p_disputa_id;
end;
$function$;

-- Funções novas nascem com execute pra anon/authenticated no Supabase: só o servidor (service_role) chama estas.
revoke all on function public.ifood_registrar_pedido(uuid, text, text, numeric, text, text, jsonb, jsonb, timestamptz, text, uuid) from public, anon, authenticated;
revoke all on function public.food99_registrar_pedido(uuid, jsonb, text, uuid) from public, anon, authenticated;
revoke all on function public.ifood_atualizar_status(uuid, text, text, uuid) from public, anon, authenticated;
revoke all on function public.ifood_registrar_saida(uuid, text, timestamptz, uuid) from public, anon, authenticated;
revoke all on function public.food99_atualizar_status(uuid, text, text, jsonb, uuid) from public, anon, authenticated;
revoke all on function public.ifood_registrar_disputa(uuid, text, text, text, text, text, timestamptz, text, jsonb, uuid) from public, anon, authenticated;
grant execute on function public.ifood_registrar_pedido(uuid, text, text, numeric, text, text, jsonb, jsonb, timestamptz, text, uuid) to service_role;
grant execute on function public.food99_registrar_pedido(uuid, jsonb, text, uuid) to service_role;
grant execute on function public.ifood_atualizar_status(uuid, text, text, uuid) to service_role;
grant execute on function public.ifood_registrar_saida(uuid, text, timestamptz, uuid) to service_role;
grant execute on function public.food99_atualizar_status(uuid, text, text, jsonb, uuid) to service_role;
grant execute on function public.ifood_registrar_disputa(uuid, text, text, text, text, text, timestamptz, text, jsonb, uuid) to service_role;
