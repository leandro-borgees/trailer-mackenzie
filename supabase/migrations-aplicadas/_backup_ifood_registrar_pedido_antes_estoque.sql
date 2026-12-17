-- Definição de produção de ifood_registrar_pedido em 2026-12-17 (pg_get_functiondef), antes de 2026-12-17_estoque.sql.
CREATE OR REPLACE FUNCTION public.ifood_registrar_pedido(p_loja_id uuid, p_origem_pedido_id text, p_codigo text, p_valor_total numeric, p_nome text, p_celular text, p_dados jsonb, p_itens jsonb, p_criado_em timestamp with time zone DEFAULT now(), p_status text DEFAULT 'em_preparo'::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
$function$;
