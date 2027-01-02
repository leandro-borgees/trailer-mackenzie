-- Super admin: visão de vendas por loja (resumo de todas + detalhe de uma), só pra is_super_admin().
-- security definer porque a RLS de `pedidos` só deixa o admin DA loja ver; aqui o dono do SaaS
-- precisa ver o total de todas. As funções checam is_super_admin() por dentro (nunca confiar em
-- client), e devolvem só números agregados — nunca linha de pedido nem dado de cliente.

create or replace function super_admin_resumo_lojas(p_dias int default 30)
returns table (
  loja_id uuid,
  nome text,
  slug text,
  ativa boolean,
  pedidos bigint,
  faturamento numeric,
  ticket_medio numeric,
  ultima_venda timestamptz
)
language plpgsql
security definer
set search_path = public, pg_temp
stable
as $$
begin
  if not is_super_admin() then
    raise exception 'só super admin';
  end if;

  return query
  select
    l.id,
    l.nome,
    l.slug,
    l.ativa,
    count(p.id),
    coalesce(sum(p.valor_total), 0),
    case when count(p.id) > 0 then round(coalesce(sum(p.valor_total), 0) / count(p.id), 2) else 0 end,
    max(p.criado_em)
  from lojas l
  left join pedidos p
    on p.loja_id = l.id
    and p.status in ('recebido', 'em_preparo', 'finalizado', 'retirado')
    and p.recebimento_pendente = false
    and p.criado_em >= now() - make_interval(days => greatest(p_dias, 1))
  group by l.id, l.nome, l.slug, l.ativa
  order by coalesce(sum(p.valor_total), 0) desc, l.nome;
end;
$$;

revoke all on function super_admin_resumo_lojas(int) from public;
grant execute on function super_admin_resumo_lojas(int) to authenticated;

create or replace function super_admin_detalhe_loja(p_loja_id uuid, p_dias int default 30)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
stable
as $$
declare
  v_desde timestamptz := now() - make_interval(days => greatest(p_dias, 1));
  v_resultado jsonb;
begin
  if not is_super_admin() then
    raise exception 'só super admin';
  end if;

  select jsonb_build_object(
    'pedidos', coalesce((select count(*) from pedidos p
      where p.loja_id = p_loja_id and p.status in ('recebido', 'em_preparo', 'finalizado', 'retirado')
        and p.recebimento_pendente = false and p.criado_em >= v_desde), 0),
    'faturamento', coalesce((select sum(p.valor_total) from pedidos p
      where p.loja_id = p_loja_id and p.status in ('recebido', 'em_preparo', 'finalizado', 'retirado')
        and p.recebimento_pendente = false and p.criado_em >= v_desde), 0),
    'produtos', coalesce((
      select jsonb_agg(t order by t.quantidade desc)
      from (
        select i.nome_produto_no_momento as nome,
               sum(i.quantidade) as quantidade,
               sum(i.quantidade * i.preco_no_momento) as receita
        from pedido_itens i
        join pedidos p on p.id = i.pedido_id
        where p.loja_id = p_loja_id and p.status in ('recebido', 'em_preparo', 'finalizado', 'retirado')
          and p.recebimento_pendente = false and p.criado_em >= v_desde
        group by i.nome_produto_no_momento
        order by sum(i.quantidade) desc
        limit 15
      ) t
    ), '[]'::jsonb),
    'por_origem', coalesce((
      select jsonb_agg(t)
      from (
        select p.origem as origem, count(*) as pedidos, sum(p.valor_total) as receita
        from pedidos p
        where p.loja_id = p_loja_id and p.status in ('recebido', 'em_preparo', 'finalizado', 'retirado')
          and p.recebimento_pendente = false and p.criado_em >= v_desde
        group by p.origem
        order by count(*) desc
      ) t
    ), '[]'::jsonb),
    'por_metodo', coalesce((
      select jsonb_agg(t)
      from (
        select coalesce(p.pagamento_metodo, 'não informado') as metodo, count(*) as pedidos, sum(p.valor_total) as receita
        from pedidos p
        where p.loja_id = p_loja_id and p.status in ('recebido', 'em_preparo', 'finalizado', 'retirado')
          and p.recebimento_pendente = false and p.criado_em >= v_desde
        group by coalesce(p.pagamento_metodo, 'não informado')
        order by count(*) desc
      ) t
    ), '[]'::jsonb)
  ) into v_resultado;

  return v_resultado;
end;
$$;

revoke all on function super_admin_detalhe_loja(uuid, int) from public;
grant execute on function super_admin_detalhe_loja(uuid, int) to authenticated;
