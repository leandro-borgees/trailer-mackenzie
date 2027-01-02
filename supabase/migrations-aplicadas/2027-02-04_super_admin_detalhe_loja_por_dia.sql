-- Amplia super_admin_detalhe_loja: vendas por dia (no período selecionado) e total do mês corrente
-- (calendário, fuso de São Paulo), pra dar uma visão de "quanto já vendeu no mês" separada do
-- período escolhido na tela (7/30/90 dias). Mesma checagem de is_super_admin() de antes.

create or replace function super_admin_detalhe_loja(p_loja_id uuid, p_dias int default 30)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
stable
as $$
declare
  v_desde timestamptz := now() - make_interval(days => greatest(p_dias, 1));
  v_inicio_mes timestamptz := date_trunc('month', now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo';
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
    'mes_atual', jsonb_build_object(
      'pedidos', coalesce((select count(*) from pedidos p
        where p.loja_id = p_loja_id and p.status in ('recebido', 'em_preparo', 'finalizado', 'retirado')
          and p.recebimento_pendente = false and p.criado_em >= v_inicio_mes), 0),
      'faturamento', coalesce((select sum(p.valor_total) from pedidos p
        where p.loja_id = p_loja_id and p.status in ('recebido', 'em_preparo', 'finalizado', 'retirado')
          and p.recebimento_pendente = false and p.criado_em >= v_inicio_mes), 0)
    ),
    'por_dia', coalesce((
      select jsonb_agg(jsonb_build_object(
        'dia', to_char(d.dia, 'YYYY-MM-DD'),
        'pedidos', coalesce(agg.pedidos, 0),
        'faturamento', coalesce(agg.faturamento, 0)
      ) order by d.dia)
      from (
        select gs::date as dia
        from generate_series(
          (now() at time zone 'America/Sao_Paulo')::date - (greatest(p_dias, 1) - 1),
          (now() at time zone 'America/Sao_Paulo')::date,
          interval '1 day'
        ) as gs
      ) d
      left join lateral (
        select count(*) as pedidos, sum(p.valor_total) as faturamento
        from pedidos p
        where p.loja_id = p_loja_id and p.status in ('recebido', 'em_preparo', 'finalizado', 'retirado')
          and p.recebimento_pendente = false
          and p.criado_em >= (d.dia::timestamp) at time zone 'America/Sao_Paulo'
          and p.criado_em < ((d.dia + 1)::timestamp) at time zone 'America/Sao_Paulo'
      ) agg on true
    ), '[]'::jsonb),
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
