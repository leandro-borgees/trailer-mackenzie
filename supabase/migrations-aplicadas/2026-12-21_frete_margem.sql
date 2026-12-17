-- Fase 7: frete e contribuição por faixa de entrega.
-- Acrescenta: 5 tabelas (só admin da loja), 2 gatilhos, pedido mínimo por faixa e duas RPCs.
-- Altera: UMA linha de _criar_pedido_core (de onde vem o mínimo da entrega; retirada não passa por ela) e o corpo
-- de criar_pedido_entrega (confere a taxa contra a regra vigente e grava a faixa). Assinaturas e permissões iguais.

set local lock_timeout = '5s';

-- faixa que cobre a distância, mesma regra de faixaPorDistancia() em src/lib/entrega/faixas.ts
create function _entrega_faixa(p_faixas jsonb, p_km numeric) returns jsonb
language sql immutable set search_path to 'public' as $$
  with f as (
    select round((e->>'ate_km')::numeric, 2) as ate, round((e->>'taxa')::numeric, 2) as taxa, e
      from jsonb_array_elements(case when jsonb_typeof(p_faixas) = 'array' then p_faixas else '[]'::jsonb end) e
     where jsonb_typeof(e->'ate_km') = 'number' and jsonb_typeof(e->'taxa') = 'number'
       and (e->>'ate_km')::numeric > 0 and (e->>'taxa')::numeric >= 0
  ), o as (
    select *, coalesce(lag(ate) over (order by ate), 0) as de from f
  )
  select jsonb_build_object('de_km', de, 'ate_km', ate, 'taxa', taxa,
           'pedido_minimo', case when jsonb_typeof(e->'pedido_minimo') = 'number' and (e->>'pedido_minimo')::numeric between 0 and 10000
                                 then round((e->>'pedido_minimo')::numeric, 2) end)
    from o where p_km >= 0 and ate >= p_km order by ate limit 1
$$;
revoke all on function _entrega_faixa(jsonb, numeric) from public, anon, authenticated;

create function _entrega_minimo(p_loja_id uuid, p_km numeric, p_global numeric) returns numeric
language sql stable security definer set search_path to 'public' as $$
  select coalesce((_entrega_faixa(faixas_entrega, p_km)->>'pedido_minimo')::numeric, p_global)
    from loja_config where loja_id = p_loja_id
$$;
revoke all on function _entrega_minimo(uuid, numeric, numeric) from public, anon, authenticated;

-- patch cirúrgico sobre a função que está no banco (ela já foi alterada por outras fases)
do $$
declare
  v_def text := pg_get_functiondef('public._criar_pedido_core(uuid,uuid,jsonb,text,text,jsonb,numeric,numeric)'::regprocedure);
  v_de text := 'into v_entrega_ativa, v_minimo from loja_config where loja_id = p_loja_id;';
  v_para text := 'into v_entrega_ativa, v_minimo from loja_config where loja_id = p_loja_id; v_minimo := coalesce(_entrega_minimo(p_loja_id, p_distancia, v_minimo), v_minimo);';
begin
  if (length(v_def) - length(replace(v_def, v_de, ''))) / length(v_de) <> 1 or position('_entrega_minimo' in v_def) > 0 then
    raise exception '_criar_pedido_core não está como esperado';
  end if;
  execute replace(v_def, v_de, v_para);
end $$;

-- faixa da venda. Tabela separada: o cliente lê `pedidos`.
create table pedido_entrega_faixas (
  pedido_id uuid primary key references pedidos(id) on delete cascade,
  loja_id uuid not null references lojas(id) on delete cascade,
  de_km numeric(6,2) not null,
  ate_km numeric(6,2) not null
);
create index idx_pedido_entrega_faixas_loja on pedido_entrega_faixas (loja_id);
alter table pedido_entrega_faixas enable row level security;
create policy "pedido_entrega_faixas: admin da loja le" on pedido_entrega_faixas for select using (is_admin_da_loja(loja_id));
revoke all on pedido_entrega_faixas from anon, authenticated;
grant select on pedido_entrega_faixas to authenticated;
grant all on pedido_entrega_faixas to service_role;

create or replace function criar_pedido_entrega(
  p_cliente_id uuid, p_loja_id uuid, p_itens jsonb, p_gateway text, p_metodo text,
  p_entrega jsonb, p_taxa numeric, p_distancia numeric
) returns uuid
language plpgsql security definer set search_path to 'public' as $$
declare
  v_cfg record;
  v_faixa jsonb;
  v_id uuid;
begin
  if p_entrega is null then
    raise exception 'Endereço de entrega ausente.';
  end if;
  -- trava a regra até o fim da transação: ninguém publica outra taxa entre a conferência e o pedido
  select entrega_ativa, faixas_entrega, raio_max_km into v_cfg from loja_config where loja_id = p_loja_id for share;
  if found and v_cfg.entrega_ativa then
    v_faixa := _entrega_faixa(v_cfg.faixas_entrega, p_distancia);
    if v_faixa is null or p_distancia > coalesce(v_cfg.raio_max_km, p_distancia)
       or (v_faixa->>'taxa')::numeric is distinct from round(coalesce(p_taxa, 0), 2) then
      raise exception 'entrega_regra_mudou';
    end if;
  end if;
  v_id := _criar_pedido_core(p_cliente_id, p_loja_id, p_itens, p_gateway, p_metodo, p_entrega, p_taxa, p_distancia);
  if v_faixa is not null then
    begin
      insert into pedido_entrega_faixas (pedido_id, loja_id, de_km, ate_km)
      values (v_id, p_loja_id, (v_faixa->>'de_km')::numeric, (v_faixa->>'ate_km')::numeric);
    exception when others then
      raise warning 'pedido_entrega_faixas: %', sqlerrm;
    end;
  end if;
  return v_id;
end $$;

-- custo real pago pela loja naquela entrega
create table pedido_entrega_custos (
  pedido_id uuid primary key references pedidos(id) on delete cascade,
  loja_id uuid not null references lojas(id) on delete cascade,
  custo numeric(10,2) not null check (custo >= 0 and custo <= 10000),
  atualizado_em timestamptz not null default now()
);
create index idx_pedido_entrega_custos_loja on pedido_entrega_custos (loja_id);
alter table pedido_entrega_custos enable row level security;
create policy "pedido_entrega_custos: admin da loja" on pedido_entrega_custos for all
  using (is_admin_da_loja(loja_id))
  with check (is_admin_da_loja(loja_id) and exists (
    select 1 from pedidos p where p.id = pedido_id and p.loja_id = pedido_entrega_custos.loja_id and p.tipo_entrega = 'entrega' and p.origem = 'proprio'));
revoke all on pedido_entrega_custos from anon, authenticated;
grant select, insert, update, delete on pedido_entrega_custos to authenticated;
grant all on pedido_entrega_custos to service_role;

-- custo de referência por faixa (estimativa). Fora de loja_config, que é de leitura pública.
create table entrega_custos_referencia (
  loja_id uuid not null references lojas(id) on delete cascade,
  ate_km numeric(6,2) not null check (ate_km > 0),
  custo numeric(10,2) not null check (custo >= 0 and custo <= 10000),
  primary key (loja_id, ate_km)
);
alter table entrega_custos_referencia enable row level security;
create policy "entrega_custos_referencia: admin da loja" on entrega_custos_referencia for all
  using (is_admin_da_loja(loja_id)) with check (is_admin_da_loja(loja_id));
revoke all on entrega_custos_referencia from anon, authenticated;
grant select, insert, update, delete on entrega_custos_referencia to authenticated;
grant all on entrega_custos_referencia to service_role;

-- custo dos itens na hora da venda (só pedido de entrega própria)
create table pedido_item_custos (
  pedido_item_id uuid primary key references pedido_itens(id) on delete cascade,
  pedido_id uuid not null references pedidos(id) on delete cascade,
  loja_id uuid not null references lojas(id) on delete cascade,
  custo_unitario numeric(10,2) not null
);
create index idx_pedido_item_custos_pedido on pedido_item_custos (pedido_id);
create index idx_pedido_item_custos_loja on pedido_item_custos (loja_id);
alter table pedido_item_custos enable row level security;
create policy "pedido_item_custos: admin da loja le" on pedido_item_custos for select using (is_admin_da_loja(loja_id));
revoke all on pedido_item_custos from anon, authenticated;
grant select on pedido_item_custos to authenticated;
grant all on pedido_item_custos to service_role;

create function _entrega_snapshot_custo_item() returns trigger
language plpgsql security definer set search_path to 'public' as $$
begin
  if new.produto_id is null then return null; end if;
  -- registro pra relatório: qualquer problema aqui não pode derrubar uma venda
  begin
    insert into pedido_item_custos (pedido_item_id, pedido_id, loja_id, custo_unitario)
    select new.id, p.id, p.loja_id, c.insumos + coalesce(c.embalagem, 0) + coalesce(c.outros, 0)
      from pedidos p
      join produto_custos c on c.loja_id = p.loja_id and c.produto_id = new.produto_id and c.tamanho_nome = coalesce(new.tamanho_nome, '')
     where p.id = new.pedido_id and p.origem = 'proprio' and p.tipo_entrega = 'entrega';
  exception when others then
    raise warning 'entrega_snapshot_custo_item: %', sqlerrm;
  end;
  return null;
end $$;
revoke all on function _entrega_snapshot_custo_item() from public, anon, authenticated;
create trigger pedido_itens_snapshot_custo_entrega after insert on pedido_itens
  for each row execute function _entrega_snapshot_custo_item();

-- quem mudou a regra de entrega, quando e de quanto pra quanto (tela, simulador ou assistente)
create table entrega_regra_alteracoes (
  id bigint generated always as identity primary key,
  loja_id uuid not null references lojas(id) on delete cascade,
  usuario_id uuid,
  em timestamptz not null default now(),
  antes jsonb not null,
  depois jsonb not null
);
create index idx_entrega_regra_alteracoes_loja on entrega_regra_alteracoes (loja_id, em desc);
alter table entrega_regra_alteracoes enable row level security;
create policy "entrega_regra_alteracoes: admin da loja le" on entrega_regra_alteracoes for select using (is_admin_da_loja(loja_id));
revoke all on entrega_regra_alteracoes from anon, authenticated;
grant select on entrega_regra_alteracoes to authenticated;
grant all on entrega_regra_alteracoes to service_role;

create function _entrega_registrar_alteracao() returns trigger
language plpgsql security definer set search_path to 'public' as $$
declare
  a jsonb := jsonb_build_object('ativa', old.entrega_ativa, 'faixas', old.faixas_entrega, 'pedido_minimo', old.pedido_minimo_entrega, 'raio_max_km', old.raio_max_km);
  d jsonb := jsonb_build_object('ativa', new.entrega_ativa, 'faixas', new.faixas_entrega, 'pedido_minimo', new.pedido_minimo_entrega, 'raio_max_km', new.raio_max_km);
begin
  if a is distinct from d then
    insert into entrega_regra_alteracoes (loja_id, usuario_id, antes, depois) values (new.loja_id, auth.uid(), a, d);
  end if;
  return null;
end $$;
revoke all on function _entrega_registrar_alteracao() from public, anon, authenticated;
create trigger loja_config_registrar_regra_entrega
  after update of entrega_ativa, faixas_entrega, pedido_minimo_entrega, raio_max_km on loja_config
  for each row execute function _entrega_registrar_alteracao();

-- publica frete e mínimo de UMA faixa. p_minimo null = volta a usar o mínimo geral.
-- p_faixas_vistas é o que o lojista tinha na tela: se outra pessoa mudou no meio, recusa.
create function entrega_publicar_faixa(p_loja_id uuid, p_ate_km numeric, p_taxa numeric, p_minimo numeric, p_faixas_vistas jsonb, p_minimo_geral_visto numeric)
returns jsonb
language plpgsql security definer set search_path to 'public' as $$
declare
  v_faixas jsonb;
  v_geral numeric;
  v_novas jsonb;
begin
  if not is_admin_da_loja(p_loja_id) then raise exception 'Sem acesso a esta loja.'; end if;
  if p_taxa is null or p_taxa < 0 or p_taxa > 10000 then raise exception 'Frete inválido.'; end if;
  if p_minimo is not null and (p_minimo < 0 or p_minimo > 10000) then raise exception 'Pedido mínimo inválido.'; end if;
  select faixas_entrega, pedido_minimo_entrega into v_faixas, v_geral from loja_config where loja_id = p_loja_id for update;
  if v_faixas is distinct from p_faixas_vistas or v_geral is distinct from p_minimo_geral_visto then
    raise exception 'entrega_regra_conflito';
  end if;
  select jsonb_agg(
           case when round((e->>'ate_km')::numeric, 2) = round(p_ate_km, 2)
                then (e - 'pedido_minimo') || jsonb_build_object('taxa', round(p_taxa, 2))
                     || case when p_minimo is null then '{}'::jsonb else jsonb_build_object('pedido_minimo', round(p_minimo, 2)) end
                else e end order by n)
    into v_novas
    from jsonb_array_elements(coalesce(v_faixas, '[]'::jsonb)) with ordinality x(e, n);
  if not exists (select 1 from jsonb_array_elements(coalesce(v_faixas, '[]'::jsonb)) e where round((e->>'ate_km')::numeric, 2) = round(p_ate_km, 2)) then
    raise exception 'Esta faixa não existe mais.';
  end if;
  update loja_config set faixas_entrega = v_novas where loja_id = p_loja_id;
  return v_novas;
end $$;
revoke all on function entrega_publicar_faixa(uuid, numeric, numeric, numeric, jsonb, numeric) from public, anon;
grant execute on function entrega_publicar_faixa(uuid, numeric, numeric, numeric, jsonb, numeric) to authenticated, service_role;

-- pedidos pagos de entrega própria no período, sem dado pessoal. O cálculo é em src/lib/entrega/margem.ts.
create function entrega_analise(p_loja_id uuid, p_de timestamptz, p_ate timestamptz) returns jsonb
language plpgsql stable security definer set search_path to 'public' as $$
declare r jsonb;
begin
  if not is_admin_da_loja(p_loja_id) then raise exception 'Sem acesso a esta loja.'; end if;
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', p.id,
    'cancelado', p.status = 'cancelado',
    'estorno', case when p.estorno_feito_em is not null then 'feito' when p.estorno_pendente_em is not null then 'pendente' end,
    'de_km', f.de_km, 'ate_km', f.ate_km, 'distancia_km', p.distancia_km,
    'subtotal', p.valor_total - p.taxa_entrega,
    'frete', p.taxa_entrega,
    'taxa_pagamento', g.taxa,
    'custo_entrega', c.custo,
    'custo_itens', i.custo)), '[]'::jsonb)
  into r
  from pedidos p
  join transacoes t on t.pedido_id = p.id
  left join pedido_entrega_faixas f on f.pedido_id = p.id
  left join pedido_entrega_custos c on c.pedido_id = p.id
  left join gateway_taxas g on g.pedido_id = p.id
  left join lateral (
    -- null se algum item está sem custo gravado ou tem complemento pago (complemento não tem custo)
    select case when bool_and(k.custo_unitario is not null and not exists (
                  select 1 from jsonb_array_elements(coalesce(it.opcoes, '[]'::jsonb)) o where coalesce((o->>'preco')::numeric, 0) > 0))
                then sum(k.custo_unitario * it.quantidade) end as custo
      from pedido_itens it
      left join pedido_item_custos k on k.pedido_item_id = it.id
     where it.pedido_id = p.id
  ) i on true
  where p.loja_id = p_loja_id and p.origem = 'proprio' and p.tipo_entrega = 'entrega'
    and p.status <> 'aguardando_pagamento'
    and t.criado_em >= p_de and t.criado_em < p_ate;
  return r;
end $$;
revoke all on function entrega_analise(uuid, timestamptz, timestamptz) from public, anon;
grant execute on function entrega_analise(uuid, timestamptz, timestamptz) to authenticated, service_role;
