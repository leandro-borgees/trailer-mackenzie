-- Aplicada em 29/12/2026 (produção, projeto "Trailer Vila Mackenzie").
-- Relatório de limitações da migração BigDim->TeiFood (29/12/2026), item 8:
-- só o máximo do GRUPO existia (ex.: "até 5 adicionais"); faltava limitar quantas vezes uma
-- MESMA opção se repete (BigDim: cada complemento no máximo 2x, mesmo com o grupo liberando mais).
alter table produto_opcoes add column limite_repeticao int check (limite_repeticao >= 1);

-- _criar_pedido_core: mesma lógica de _backup__criar_pedido_core_antes_preco_original.sql / produção
-- atual, só acrescentando a checagem do limite por opção dentro do loop de v_escolha.
create or replace function public._criar_pedido_core(p_cliente_id uuid, p_loja_id uuid, p_itens jsonb, p_gateway text, p_metodo text, p_entrega jsonb default null::jsonb, p_taxa numeric default 0, p_distancia numeric default null::numeric)
returns uuid
language plpgsql
security definer
set search_path to 'public'
as $function$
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
    select entrega_ativa, pedido_minimo_entrega into v_entrega_ativa, v_minimo from loja_config where loja_id = p_loja_id; v_minimo := coalesce(_entrega_minimo(p_loja_id, p_distancia, v_minimo), v_minimo);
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

  perform 1 from estoque_produtos e
    where e.loja_id = p_loja_id and e.ativo
      and e.produto_id in (
        select (x->>'produto_id')::uuid from jsonb_array_elements(p_itens) x where (x->>'produto_id') ~ v_uuid_regex
      )
    order by e.produto_id
    for update;

  perform 1 from ingredientes g
    where g.id in (
      select l.ingrediente_id from ficha_linhas l join produto_ficha f on f.produto_id = l.produto_id and f.ativa
      where l.loja_id = p_loja_id and l.produto_id in (
        select (x->>'produto_id')::uuid from jsonb_array_elements(p_itens) x where (x->>'produto_id') ~ v_uuid_regex
      )
    )
    order by g.id
    for update;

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

      if v_opcao.limite_repeticao is not null and v_qtd_opcao > v_opcao.limite_repeticao then
        raise exception 'Escolha no máximo % de "%".', v_opcao.limite_repeticao, v_opcao.nome;
      end if;

      v_extra := v_extra + v_opcao.preco * v_qtd_opcao;
      v_snapshot := v_snapshot || jsonb_build_array(
        jsonb_build_object('opcao_id', v_opcao.id, 'nome', v_opcao.nome, 'quantidade', v_qtd_opcao, 'preco', v_opcao.preco)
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

    insert into pedido_itens (pedido_id, produto_id, tamanho_id, nome_produto_no_momento, tamanho_nome, quantidade, preco_no_momento, preco_original, observacoes, opcoes)
    values (
      v_pedido_id, v_produto.id, case when (v_item->>'tamanho_id') is not null then v_tamanho.id end, v_produto.nome, v_tamanho_nome,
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
$function$;
