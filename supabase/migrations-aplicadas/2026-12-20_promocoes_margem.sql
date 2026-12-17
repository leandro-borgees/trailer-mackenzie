-- Aplicada em produção em 17/12/2026. Fase 6 (simulador de margem e resultados das promoções).
-- Só ACRESCENTA: três tabelas, um gatilho em pedido_itens e duas funções de leitura.
-- Não altera _criar_pedido_core, percentual_promocao nem a tabela promocoes.

begin;
set local lock_timeout = '5s';

-- custo variável por produto (e por tamanho, pelo nome; '' = sem tamanho). Fora de `produtos`, que é de leitura pública.
create table produto_custos (
  produto_id uuid not null references produtos(id) on delete cascade,
  tamanho_nome text not null default '',
  loja_id uuid not null references lojas(id) on delete cascade,
  insumos numeric(10,2) not null check (insumos >= 0),
  embalagem numeric(10,2) check (embalagem >= 0),
  outros numeric(10,2) check (outros >= 0),
  atualizado_em timestamptz not null default now(),
  primary key (produto_id, tamanho_nome)
);
create index idx_produto_custos_loja on produto_custos (loja_id);
alter table produto_custos enable row level security;
create policy "produto_custos: admin da loja" on produto_custos for all
  using (is_admin_da_loja(loja_id))
  with check (is_admin_da_loja(loja_id) and exists (select 1 from produtos p where p.id = produto_id and p.loja_id = produto_custos.loja_id));
revoke all on produto_custos from anon, authenticated;
grant select, insert, update, delete on produto_custos to authenticated;
grant all on produto_custos to service_role;

-- simulações salvas. O checkout nunca lê esta tabela: rascunho não mexe no preço público.
create table promocao_rascunhos (
  id uuid primary key default gen_random_uuid(),
  loja_id uuid not null references lojas(id) on delete cascade,
  produto_id uuid not null references produtos(id) on delete cascade,
  nome text not null check (length(trim(nome)) between 1 and 120),
  dados jsonb not null check (pg_column_size(dados) < 4000),
  atualizado_em timestamptz not null default now()
);
create index idx_promocao_rascunhos_loja on promocao_rascunhos (loja_id, atualizado_em desc);
alter table promocao_rascunhos enable row level security;
create policy "promocao_rascunhos: admin da loja" on promocao_rascunhos for all
  using (is_admin_da_loja(loja_id))
  with check (is_admin_da_loja(loja_id) and exists (select 1 from produtos p where p.id = produto_id and p.loja_id = promocao_rascunhos.loja_id));
revoke all on promocao_rascunhos from anon, authenticated;
grant select, insert, update, delete on promocao_rascunhos to authenticated;
grant all on promocao_rascunhos to service_role;

-- promoção aplicada a cada item vendido, com o custo cadastrado naquele momento.
-- promocao_id sem FK de propósito: apagar ou editar a promoção não mexe no histórico.
-- Tabela separada de pedido_itens porque o cliente lê os itens dele e não pode ver custo.
create table pedido_item_promocoes (
  pedido_item_id uuid primary key references pedido_itens(id) on delete cascade,
  pedido_id uuid not null references pedidos(id) on delete cascade,
  loja_id uuid not null references lojas(id) on delete cascade,
  promocao_id uuid not null,
  promocao_nome text not null,
  percentual numeric(5,2) not null,
  custo_unitario numeric(10,2),
  criado_em timestamptz not null default now()
);
create index idx_pedido_item_promocoes_loja on pedido_item_promocoes (loja_id);
create index idx_pedido_item_promocoes_pedido on pedido_item_promocoes (pedido_id);
alter table pedido_item_promocoes enable row level security;
create policy "pedido_item_promocoes: admin da loja le" on pedido_item_promocoes for select using (is_admin_da_loja(loja_id));
revoke all on pedido_item_promocoes from anon, authenticated;
grant select on pedido_item_promocoes to authenticated;
grant all on pedido_item_promocoes to service_role;

create function _promocao_vincular_item() returns trigger
language plpgsql security definer set search_path to 'public' as $$
declare
  v_loja uuid;
  v_categoria text;
  v_promo promocoes%rowtype;
  v_custo numeric(10,2);
begin
  if new.produto_id is null or new.preco_original is null or new.preco_no_momento >= new.preco_original then
    return null;
  end if;
  -- registro pra relatório: qualquer problema aqui não pode derrubar uma venda
  begin
    select loja_id into v_loja from pedidos where id = new.pedido_id and origem = 'proprio';
    if v_loja is null then return null; end if;
    select categoria into v_categoria from produtos where id = new.produto_id and loja_id = v_loja;
    -- mesma regra de percentual_promocao (maior vigente); empate: a do produto, depois a mais antiga
    select * into v_promo from promocoes
     where loja_id = v_loja and ativa
       and (inicio is null or inicio <= now()) and (fim is null or fim > now())
       and ((escopo = 'produto' and produto_id = new.produto_id) or (escopo = 'categoria' and categoria is not distinct from v_categoria))
     order by percentual desc, (escopo = 'produto') desc, criado_em, id
     limit 1;
    if v_promo.id is null then return null; end if;
    select insumos + coalesce(embalagem, 0) + coalesce(outros, 0) into v_custo
      from produto_custos where produto_id = new.produto_id and tamanho_nome = coalesce(new.tamanho_nome, '');
    insert into pedido_item_promocoes (pedido_item_id, pedido_id, loja_id, promocao_id, promocao_nome, percentual, custo_unitario)
    values (new.id, new.pedido_id, v_loja, v_promo.id, v_promo.nome, v_promo.percentual, v_custo);
  exception when others then
    raise warning 'promocao_vincular_item: %', sqlerrm;
  end;
  return null;
end $$;
revoke all on function _promocao_vincular_item() from public, anon, authenticated;

create trigger pedido_itens_vincular_promocao after insert on pedido_itens
  for each row execute function _promocao_vincular_item();

-- Resultados por campanha e produto. Pedido conta pela data da confirmação do pagamento (transacoes.criado_em).
create function promocao_resultados(p_loja_id uuid, p_de timestamptz, p_ate timestamptz)
returns jsonb
language plpgsql stable security definer set search_path to 'public' as $$
declare r jsonb;
begin
  if not is_admin_da_loja(p_loja_id) then raise exception 'Sem acesso a esta loja.'; end if;
  with itens as (
    select l.promocao_id, l.promocao_nome, l.percentual, l.custo_unitario,
           i.produto_id, i.nome_produto_no_momento as produto, coalesce(i.tamanho_nome, '') as tamanho,
           i.quantidade as q, i.preco_no_momento as preco, i.preco_original as original,
           jsonb_array_length(coalesce(i.opcoes, '[]'::jsonb)) > 0
             and exists (select 1 from jsonb_array_elements(i.opcoes) o where coalesce((o->>'preco')::numeric, 0) > 0) as complemento_pago,
           p.id as pedido_id, p.status, p.estorno_pendente_em, p.estorno_feito_em,
           g.taxa * (i.preco_no_momento * i.quantidade) / nullif(t.valor, 0) as taxa,
           g.pedido_id is null and t.taxa_pendente as taxa_aguardando
      from pedido_item_promocoes l
      join pedido_itens i on i.id = l.pedido_item_id
      join pedidos p on p.id = l.pedido_id
      join transacoes t on t.pedido_id = p.id
      left join gateway_taxas g on g.pedido_id = p.id
     where l.loja_id = p_loja_id and p.loja_id = p_loja_id
       and t.criado_em >= p_de and t.criado_em < p_ate
       and p.status <> 'aguardando_pagamento'
  ), grupos as (
    select promocao_id, promocao_nome, percentual, produto_id, produto, tamanho,
      count(distinct pedido_id) filter (where status <> 'cancelado') as pedidos,
      coalesce(sum(q) filter (where status <> 'cancelado'), 0) as unidades,
      coalesce(sum(preco * q) filter (where status <> 'cancelado'), 0) as receita,
      coalesce(sum((original - preco) * q) filter (where status <> 'cancelado'), 0) as desconto,
      coalesce(sum(q) filter (where status <> 'cancelado' and custo_unitario is not null and not complemento_pago), 0) as unidades_com_custo,
      coalesce(sum(preco * q) filter (where status <> 'cancelado' and custo_unitario is not null and not complemento_pago), 0) as receita_com_custo,
      coalesce(sum(custo_unitario * q) filter (where status <> 'cancelado' and not complemento_pago), 0) as custo,
      coalesce(sum(taxa) filter (where status <> 'cancelado' and custo_unitario is not null and not complemento_pago), 0) as taxa,
      coalesce(sum(q) filter (where status <> 'cancelado' and custo_unitario is not null and not complemento_pago and taxa is null), 0) as unidades_sem_taxa,
      coalesce(sum(q) filter (where status <> 'cancelado' and taxa_aguardando), 0) as unidades_taxa_aguardando,
      coalesce(sum(q) filter (where status <> 'cancelado' and complemento_pago), 0) as unidades_complemento_pago,
      coalesce(sum(q) filter (where status = 'cancelado'), 0) as unidades_canceladas,
      count(distinct pedido_id) filter (where status = 'cancelado') as pedidos_cancelados,
      count(distinct pedido_id) filter (where estorno_feito_em is not null) as estornos_feitos,
      count(distinct pedido_id) filter (where estorno_pendente_em is not null and estorno_feito_em is null) as estornos_pendentes
    from itens group by 1, 2, 3, 4, 5, 6
  )
  select jsonb_build_object(
    'grupos', coalesce((select jsonb_agg(to_jsonb(grupos) || jsonb_build_object('taxa', round(taxa, 2)) order by receita desc) from grupos), '[]'::jsonb),
    'sem_vinculo', (
      select jsonb_build_object(
        'com_desconto', coalesce(sum(i.quantidade) filter (where i.preco_no_momento < i.preco_original and l.pedido_item_id is null), 0),
        'sem_registro', coalesce(sum(i.quantidade) filter (where i.preco_original is null), 0))
      from pedidos p
      join transacoes t on t.pedido_id = p.id
      join pedido_itens i on i.pedido_id = p.id
      left join pedido_item_promocoes l on l.pedido_item_id = i.id
      where p.loja_id = p_loja_id and p.origem = 'proprio' and p.status not in ('aguardando_pagamento', 'cancelado')
        and t.criado_em >= p_de and t.criado_em < p_ate)
  ) into r;
  return r;
end $$;
revoke all on function promocao_resultados(uuid, timestamptz, timestamptz) from public, anon;
grant execute on function promocao_resultados(uuid, timestamptz, timestamptz) to authenticated, service_role;

-- Vendas de um produto no site num período e na mesma faixa (mesmos dias da semana) logo antes.
create function promocao_comparativo(p_loja_id uuid, p_produto_id uuid, p_de timestamptz, p_ate timestamptz)
returns jsonb
language plpgsql stable security definer set search_path to 'public' as $$
declare
  v_recuo interval := make_interval(days => (ceil(extract(epoch from p_ate - p_de) / 604800.0) * 7)::int);
  r jsonb;
begin
  if not is_admin_da_loja(p_loja_id) then raise exception 'Sem acesso a esta loja.'; end if;
  with faixas as (
    select 'atual' as nome, p_de as de, p_ate as ate
    union all select 'anterior', p_de - v_recuo, p_ate - v_recuo
  )
  select jsonb_object_agg(f.nome, jsonb_build_object('de', f.de, 'ate', f.ate, 'unidades', v.unidades, 'receita', v.receita))
    into r
  from faixas f
  cross join lateral (
    select coalesce(sum(i.quantidade), 0) as unidades, coalesce(sum(i.preco_no_momento * i.quantidade), 0) as receita
      from pedidos p
      join transacoes t on t.pedido_id = p.id
      join pedido_itens i on i.pedido_id = p.id
     where p.loja_id = p_loja_id and p.origem = 'proprio' and p.status not in ('aguardando_pagamento', 'cancelado')
       and i.produto_id = p_produto_id and t.criado_em >= f.de and t.criado_em < f.ate
  ) v;
  return r;
end $$;
revoke all on function promocao_comparativo(uuid, uuid, timestamptz, timestamptz) from public, anon;
grant execute on function promocao_comparativo(uuid, uuid, timestamptz, timestamptz) to authenticated, service_role;

commit;
