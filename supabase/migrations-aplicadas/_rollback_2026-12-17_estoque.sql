-- Desfaz o efeito de 2026-12-17_estoque.sql sobre checkout, pagamento e iFood. NÃO aplicar junto com a migration:
-- é só pra emergência. Tabelas, colunas e funções estoque_* ficam (sem uso), nenhum dado é apagado.
-- Antes: resolver os pedidos com estoque_pendente_em preenchido (pagos esperando decisão do lojista).
begin;
drop trigger if exists pedidos_estoque_status on pedidos;
drop trigger if exists pedido_itens_reservar_estoque on pedido_itens;
drop trigger if exists pedidos_estoque_estorno on pedidos;
drop trigger if exists transacoes_taxa_e_estorno on transacoes;

-- Definição de produção de _criar_pedido_core em 2026-12-17 (pg_get_functiondef), antes de 2026-12-17_estoque.sql.
CREATE OR REPLACE FUNCTION public._criar_pedido_core(p_cliente_id uuid, p_loja_id uuid, p_itens jsonb, p_gateway text, p_metodo text, p_entrega jsonb DEFAULT NULL::jsonb, p_taxa numeric DEFAULT 0, p_distancia numeric DEFAULT NULL::numeric)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_pedido_id uuid;
  v_total numeric(10,2) := 0;
  v_item jsonb;
  v_produto produtos%rowtype;
  v_tamanho produto_tamanhos%rowtype;
  v_preco numeric(10,2);
  v_preco_base numeric(10,2);
  v_tamanho_nome text;
  v_uuid_regex text := '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$';
  v_msg_item text := 'Um item do carrinho não existe mais. Remova-o e tente novamente.';
  v_msg_opcao text := 'Um complemento do carrinho não está mais disponível. Remova o item e tente novamente.';
  v_escolha jsonb;
  v_opcao produto_opcoes%rowtype;
  v_grupo produto_grupos%rowtype;
  v_qtd_opcao int;
  v_qtd_grupo int;
  v_extra numeric(10,2);
  v_snapshot jsonb;
  v_lista jsonb;
  v_minimo numeric(10,2);
  v_entrega_ativa boolean;
begin
  if p_cliente_id is null then
    raise exception 'É necessário estar logado para fazer um pedido';
  end if;

  if p_gateway not in ('pagbank', 'mercado_pago') then
    raise exception 'Gateway de pagamento inválido: %', p_gateway;
  end if;

  if p_metodo is not null and p_metodo not in ('pix', 'debito', 'credito') then
    raise exception 'Método de pagamento inválido: %', p_metodo;
  end if;

  if not exists (select 1 from lojas where id = p_loja_id and ativa = true) then
    raise exception 'Loja inválida ou inativa.';
  end if;

  if not loja_aberta_agora(p_loja_id) then
    raise exception 'A loja está fechada no momento e não está recebendo pedidos.';
  end if;

  if p_entrega is not null then
    select entrega_ativa, pedido_minimo_entrega into v_entrega_ativa, v_minimo from loja_config where loja_id = p_loja_id;
    if not coalesce(v_entrega_ativa, false) then
      raise exception 'Esta loja não faz entrega no momento.';
    end if;
    if coalesce(p_taxa, 0) < 0 then
      raise exception 'Taxa de entrega inválida.';
    end if;
  end if;

  insert into pedidos (cliente_id, status, valor_total, pagamento_gateway, pagamento_metodo, loja_id,
                       tipo_entrega, endereco_entrega, distancia_km, taxa_entrega, entrega_status)
  values (p_cliente_id, 'aguardando_pagamento', 0, p_gateway, p_metodo, p_loja_id,
          case when p_entrega is null then 'retirada' else 'entrega' end, p_entrega, p_distancia, coalesce(p_taxa, 0),
          case when p_entrega is null then null else 'aguardando_despacho' end)
  returning id into v_pedido_id;

  for v_item in select * from jsonb_array_elements(p_itens) loop
    if (v_item->>'produto_id') !~ v_uuid_regex then
      raise exception '%', v_msg_item;
    end if;

    select * into v_produto from produtos
      where id = (v_item->>'produto_id')::uuid and ativo = true and disponivel_hoje = true and loja_id = p_loja_id;

    if v_produto.id is null then
      raise exception '%', v_msg_item;
    end if;

    v_tamanho_nome := null;
    if (v_item->>'tamanho_id') is not null then
      if (v_item->>'tamanho_id') !~ v_uuid_regex then
        raise exception '%', v_msg_item;
      end if;

      select * into v_tamanho from produto_tamanhos
        where id = (v_item->>'tamanho_id')::uuid and produto_id = v_produto.id;
      if v_tamanho.id is null then
        raise exception '%', v_msg_item;
      end if;
      v_preco := v_tamanho.preco;
      v_tamanho_nome := v_tamanho.nome;
    else
      v_preco := v_produto.preco;
    end if;

    v_preco_base := v_preco;
    v_preco := round(
      v_preco * (1 - percentual_promocao(p_loja_id, v_produto.id, v_produto.categoria) / 100),
      2
    );

    v_extra := 0;
    v_snapshot := '[]'::jsonb;
    v_lista := case when jsonb_typeof(v_item->'opcoes') = 'array' then v_item->'opcoes' else '[]'::jsonb end;

    for v_escolha in select * from jsonb_array_elements(v_lista) loop
      if coalesce(v_escolha->>'opcao_id', '') !~ v_uuid_regex then
        raise exception '%', v_msg_opcao;
      end if;
      if coalesce(v_escolha->>'quantidade', '1') !~ '^[0-9]{1,3}$' or coalesce(v_escolha->>'quantidade', '1')::int < 1 then
        raise exception '%', v_msg_opcao;
      end if;
      v_qtd_opcao := coalesce(v_escolha->>'quantidade', '1')::int;

      select o.* into v_opcao
        from produto_opcoes o join produto_grupos g on g.id = o.grupo_id
        where o.id = (v_escolha->>'opcao_id')::uuid and g.produto_id = v_produto.id and o.disponivel = true;
      if v_opcao.id is null then
        raise exception '%', v_msg_opcao;
      end if;

      v_extra := v_extra + v_opcao.preco * v_qtd_opcao;
      v_snapshot := v_snapshot || jsonb_build_array(
        jsonb_build_object('nome', v_opcao.nome, 'quantidade', v_qtd_opcao, 'preco', v_opcao.preco)
      );
    end loop;

    for v_grupo in select * from produto_grupos where produto_id = v_produto.id loop
      select coalesce(sum(coalesce(e->>'quantidade', '1')::int), 0) into v_qtd_grupo
        from jsonb_array_elements(v_lista) e
        where (e->>'opcao_id')::uuid in (select id from produto_opcoes where grupo_id = v_grupo.id);

      if v_qtd_grupo < v_grupo.minimo or v_qtd_grupo > v_grupo.maximo then
        raise exception 'Escolha os complementos de "%" (de % a %).', v_grupo.nome, v_grupo.minimo, v_grupo.maximo;
      end if;
    end loop;

    v_preco := v_preco + v_extra;
    v_preco_base := v_preco_base + v_extra; -- preço sem promoção (promoção só vale no preço base)

    insert into pedido_itens (pedido_id, produto_id, nome_produto_no_momento, tamanho_nome, quantidade, preco_no_momento, preco_original, observacoes, opcoes)
    values (
      v_pedido_id, v_produto.id, v_produto.nome, v_tamanho_nome,
      (v_item->>'quantidade')::int, v_preco, v_preco_base, v_item->>'observacoes',
      case when jsonb_array_length(v_snapshot) > 0 then v_snapshot end
    );

    v_total := v_total + v_preco * (v_item->>'quantidade')::int;
  end loop;

  -- pedido mínimo da entrega vale sobre os ITENS (sem a taxa)
  if p_entrega is not null and v_total < coalesce(v_minimo, 0) then
    raise exception 'O pedido mínimo para entrega é R$ %.', to_char(v_minimo, 'FM999990D00');
  end if;

  update pedidos set valor_total = v_total + coalesce(p_taxa, 0) where id = v_pedido_id;

  return v_pedido_id;
end;
$function$
;

-- Definição de produção de confirmar_pagamento_pedido em 2026-12-17 (pg_get_functiondef), antes de 2026-12-17_estoque.sql.
CREATE OR REPLACE FUNCTION public.confirmar_pagamento_pedido(p_id uuid, p_referencia text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  update pedidos p
  set status = 'em_preparo',
      pagamento_referencia = p_referencia,
      pronto_estimado_em = now() + make_interval(
        mins => coalesce((select tempo_preparo_minutos from loja_config where loja_id = p.loja_id), 20)
              + case when p.tipo_entrega = 'entrega'
                     then coalesce((select entrega_acrescimo_min from loja_config where loja_id = p.loja_id), 0) else 0 end
      ),
      atualizado_em = now()
  where p.id = p_id and p.status = 'aguardando_pagamento';
end;
$function$
;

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

commit;
