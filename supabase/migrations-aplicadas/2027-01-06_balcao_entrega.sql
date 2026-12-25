-- Caixa: pedido por telefone com entrega (taxa conferida pela regra da loja) e pagamento na entrega.
-- Continua origem 'balcao' (estoque, ingredientes e cancelamento do balcão valem iguais).
-- Depende de 2027-01-05_balcao_desconto.sql (que depende de 2027-01-02) e de 2026-12-21_frete_margem (_entrega_faixa).

drop function balcao_vender(uuid,uuid,jsonb,jsonb,numeric,text,uuid,boolean,numeric,text,numeric);

create function balcao_vender(p_loja_id uuid, p_chave uuid, p_itens jsonb, p_pagamentos jsonb, p_total numeric,
  p_nome text default null, p_cliente_fiado uuid default null, p_entregue boolean default false, p_recebido numeric default null,
  p_desconto_tipo text default null, p_desconto numeric default null,
  p_entrega jsonb default null, p_taxa numeric default null, p_distancia numeric default null, p_telefone text default null, p_pagar_na_entrega boolean default false)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  s uuid := _caixa_aberto(p_loja_id);
  v_pedido_id uuid; v_total numeric(10,2) := 0; v_item jsonb;
  v_produto produtos%rowtype; v_tamanho produto_tamanhos%rowtype; v_preco numeric(10,2); v_preco_base numeric(10,2); v_tamanho_nome text;
  v_uuid_regex text := '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$';
  v_msg_item text := 'Um item não está mais disponível. Tire-o e tente novamente.';
  v_msg_opcao text := 'Um complemento não está mais disponível. Tire o item e tente novamente.';
  v_escolha jsonb; v_opcao produto_opcoes%rowtype; v_grupo produto_grupos%rowtype; v_qtd_opcao int; v_qtd_grupo int;
  v_extra numeric(10,2); v_snapshot jsonb; v_lista jsonb;
  v_pag jsonb; v_soma numeric(10,2) := 0; v_dinheiro numeric(10,2) := 0; v_fiado numeric(10,2) := 0; v_troco numeric(10,2) := 0; v_metodo text; v_prep int;
  v_antiga record;
  v_subtotal numeric(10,2); v_desc numeric(10,2) := 0;
  v_cfg record; v_faixa jsonb; v_taxa numeric(10,2) := 0; v_tel text := left(trim(coalesce(p_telefone, '')), 30);
begin
  if p_chave is null then raise exception 'Venda sem identificação. Recarregue a tela.'; end if;
  -- clique repetido: devolve a venda já feita
  select id, valor_total, origem_dados into v_antiga from pedidos where balcao_chave = p_chave and loja_id = p_loja_id;
  if found then
    return jsonb_build_object('id', v_antiga.id, 'total', v_antiga.valor_total, 'troco', coalesce((v_antiga.origem_dados->>'troco')::numeric, 0), 'repetida', true);
  end if;
  if jsonb_typeof(p_itens) <> 'array' or jsonb_array_length(p_itens) = 0 then raise exception 'Adicione ao menos um item.'; end if;

  -- pedido por telefone com entrega: a taxa tem que ser a da regra da loja para a distância
  if p_entrega is not null then
    if jsonb_typeof(p_entrega) <> 'object' or coalesce(trim(p_entrega->>'logradouro'), '') = '' or coalesce(trim(p_entrega->>'numero'), '') = ''
       or coalesce(trim(p_entrega->>'cidade'), '') = '' or coalesce(trim(p_entrega->>'uf'), '') = '' or coalesce(trim(p_entrega->>'cep'), '') = '' then
      raise exception 'Complete o endereço da entrega.';
    end if;
    if coalesce(trim(p_nome), '') = '' then raise exception 'Informe o nome de quem pediu.'; end if;
    if length(regexp_replace(v_tel, '[^0-9]', '', 'g')) < 8 then raise exception 'Informe o telefone de quem pediu.'; end if;
    if p_entregue then raise exception 'Pedido com entrega não sai como já entregue.'; end if;
    select entrega_ativa, faixas_entrega, raio_max_km, entrega_acrescimo_min into v_cfg from loja_config where loja_id = p_loja_id for share;
    if not found or not coalesce(v_cfg.entrega_ativa, false) then raise exception 'Esta loja não faz entrega no momento.'; end if;
    v_faixa := _entrega_faixa(v_cfg.faixas_entrega, p_distancia);
    if p_distancia is null or v_faixa is null or p_distancia > coalesce(v_cfg.raio_max_km, p_distancia)
       or (v_faixa->>'taxa')::numeric is distinct from round(coalesce(p_taxa, -1), 2) then
      raise exception 'A taxa de entrega mudou ou o endereço está fora da área. Calcule de novo.';
    end if;
    v_taxa := (v_faixa->>'taxa')::numeric;
  elsif p_pagar_na_entrega then
    raise exception 'Pagar na entrega só vale para pedido com entrega.';
  end if;

  insert into pedidos (cliente_id, status, valor_total, pagamento_gateway, loja_id, tipo_entrega, origem, cliente_nome_externo, balcao_chave,
    cliente_celular_externo, endereco_entrega, distancia_km, taxa_entrega, entrega_status)
  values (null, 'aguardando_pagamento', 0, 'balcao', p_loja_id, case when p_entrega is null then 'retirada' else 'entrega' end, 'balcao', coalesce(nullif(left(trim(coalesce(p_nome, '')), 80), ''), 'Balcão'), p_chave,
    nullif(v_tel, ''), p_entrega, case when p_entrega is not null then p_distancia end, v_taxa, case when p_entrega is not null then 'aguardando_despacho' end)
  returning id into v_pedido_id;

  perform 1 from estoque_produtos e
    where e.loja_id = p_loja_id and e.ativo
      and e.produto_id in (select (x->>'produto_id')::uuid from jsonb_array_elements(p_itens) x where (x->>'produto_id') ~ v_uuid_regex)
    order by e.produto_id for update;
  perform 1 from ingredientes g
    where g.id in (
      select l.ingrediente_id from ficha_linhas l join produto_ficha f on f.produto_id = l.produto_id and f.ativa
      where l.loja_id = p_loja_id and l.produto_id in (select (x->>'produto_id')::uuid from jsonb_array_elements(p_itens) x where (x->>'produto_id') ~ v_uuid_regex))
    order by g.id for update;

  -- mesma validação e mesmo preço do site (_criar_pedido_core)
  for v_item in select * from jsonb_array_elements(p_itens) loop
    if coalesce(v_item->>'produto_id', '') !~ v_uuid_regex or coalesce(v_item->>'quantidade', '') !~ '^[1-9][0-9]{0,2}$' then raise exception '%', v_msg_item; end if;
    select * into v_produto from produtos where id = (v_item->>'produto_id')::uuid and ativo = true and disponivel_hoje = true and loja_id = p_loja_id;
    if v_produto.id is null then raise exception '%', v_msg_item; end if;
    v_tamanho_nome := null;
    if (v_item->>'tamanho_id') is not null then
      if (v_item->>'tamanho_id') !~ v_uuid_regex then raise exception '%', v_msg_item; end if;
      select * into v_tamanho from produto_tamanhos where id = (v_item->>'tamanho_id')::uuid and produto_id = v_produto.id;
      if v_tamanho.id is null then raise exception '%', v_msg_item; end if;
      v_preco := v_tamanho.preco; v_tamanho_nome := v_tamanho.nome;
    else
      v_preco := v_produto.preco;
    end if;
    v_preco_base := v_preco;
    v_preco := round(v_preco * (1 - percentual_promocao(p_loja_id, v_produto.id, v_produto.categoria) / 100), 2);
    v_extra := 0; v_snapshot := '[]'::jsonb;
    v_lista := case when jsonb_typeof(v_item->'opcoes') = 'array' then v_item->'opcoes' else '[]'::jsonb end;
    for v_escolha in select * from jsonb_array_elements(v_lista) loop
      if coalesce(v_escolha->>'opcao_id', '') !~ v_uuid_regex then raise exception '%', v_msg_opcao; end if;
      if coalesce(v_escolha->>'quantidade', '1') !~ '^[1-9][0-9]{0,2}$' then raise exception '%', v_msg_opcao; end if;
      v_qtd_opcao := coalesce(v_escolha->>'quantidade', '1')::int;
      select o.* into v_opcao from produto_opcoes o join produto_grupos g on g.id = o.grupo_id
        where o.id = (v_escolha->>'opcao_id')::uuid and g.produto_id = v_produto.id and o.disponivel = true;
      if v_opcao.id is null then raise exception '%', v_msg_opcao; end if;
      v_extra := v_extra + v_opcao.preco * v_qtd_opcao;
      v_snapshot := v_snapshot || jsonb_build_array(jsonb_build_object('opcao_id', v_opcao.id, 'nome', v_opcao.nome, 'quantidade', v_qtd_opcao, 'preco', v_opcao.preco));
    end loop;
    for v_grupo in select * from produto_grupos where produto_id = v_produto.id loop
      select coalesce(sum(coalesce(e->>'quantidade', '1')::int), 0) into v_qtd_grupo from jsonb_array_elements(v_lista) e
        where (e->>'opcao_id')::uuid in (select id from produto_opcoes where grupo_id = v_grupo.id);
      if v_qtd_grupo < v_grupo.minimo or v_qtd_grupo > v_grupo.maximo then
        raise exception 'Escolha os complementos de "%" (de % a %).', v_grupo.nome, v_grupo.minimo, v_grupo.maximo;
      end if;
    end loop;
    v_preco := v_preco + v_extra; v_preco_base := v_preco_base + v_extra;
    insert into pedido_itens (pedido_id, produto_id, tamanho_id, nome_produto_no_momento, tamanho_nome, quantidade, preco_no_momento, preco_original, observacoes, opcoes)
    values (v_pedido_id, v_produto.id, case when (v_item->>'tamanho_id') is not null then v_tamanho.id end, v_produto.nome, v_tamanho_nome,
      (v_item->>'quantidade')::int, v_preco, v_preco_base, v_item->>'observacoes', case when jsonb_array_length(v_snapshot) > 0 then v_snapshot end);
    v_total := v_total + v_preco * (v_item->>'quantidade')::int;
  end loop;

  -- desconto sobre os itens: o valor sai daqui, nunca da tela
  v_subtotal := v_total;
  if coalesce(p_desconto, 0) <> 0 then
    if p_desconto_tipo is null or p_desconto_tipo not in ('valor','percentual') or p_desconto < 0 or (p_desconto_tipo = 'percentual' and p_desconto > 100) then
      raise exception 'Desconto inválido.';
    end if;
    if p_desconto_tipo = 'percentual' then
      v_desc := round(v_total * round(p_desconto, 2) / 100, 2);
    else
      if round(p_desconto, 2) >= v_total then raise exception 'O desconto precisa ser menor que o total dos itens.'; end if;
      v_desc := round(p_desconto, 2);
    end if;
    if v_desc >= v_total then raise exception 'O desconto precisa ser menor que o total dos itens.'; end if;
    v_total := v_total - v_desc;
  end if;

  -- o desconto é só dos itens; a taxa entra depois
  v_total := v_total + v_taxa;

  if p_total is null or round(p_total, 2) <> v_total then
    raise exception 'O total mudou para R$ %. Confira antes de cobrar.', to_char(v_total, 'FM999990D00');
  end if;
  if jsonb_typeof(p_pagamentos) <> 'array' then raise exception 'Informe o pagamento.'; end if;
  for v_pag in select * from jsonb_array_elements(p_pagamentos) loop
    if coalesce(v_pag->>'forma', '') not in ('dinheiro','pix','debito','credito','fiado') or coalesce((v_pag->>'valor')::numeric, 0) <= 0 then
      raise exception 'Pagamento inválido.';
    end if;
    v_soma := v_soma + round((v_pag->>'valor')::numeric, 2);
    if v_pag->>'forma' = 'dinheiro' then v_dinheiro := v_dinheiro + round((v_pag->>'valor')::numeric, 2); end if;
    if v_pag->>'forma' = 'fiado' then v_fiado := v_fiado + round((v_pag->>'valor')::numeric, 2); end if;
    v_metodo := case when v_metodo is null or v_metodo = v_pag->>'forma' then v_pag->>'forma' else 'misto' end;
  end loop;
  if v_soma <> v_total then raise exception 'Os pagamentos não fecham com o total.'; end if;
  if p_pagar_na_entrega and v_fiado > 0 then raise exception 'Fiado não é cobrado na entrega.'; end if;
  if v_fiado > 0 and not exists (select 1 from clientes_manuais where id = p_cliente_fiado and loja_id = p_loja_id) then
    raise exception 'Escolha o cliente do fiado.';
  end if;
  if v_dinheiro > 0 and p_recebido is not null then
    if round(p_recebido, 2) < v_dinheiro then raise exception 'O valor recebido é menor que o cobrado em dinheiro.'; end if;
    v_troco := round(p_recebido, 2) - v_dinheiro;
  end if;

  select tempo_preparo_minutos into v_prep from loja_config where loja_id = p_loja_id;
  update pedidos set valor_total = v_total, pagamento_metodo = v_metodo,
    origem_dados = jsonb_build_object('troco', v_troco, 'pagamentos', p_pagamentos)
      || case when v_desc > 0 then jsonb_build_object('desconto', jsonb_build_object('tipo', p_desconto_tipo, 'informado', round(p_desconto, 2), 'valor', v_desc, 'subtotal', v_subtotal, 'por', auth.uid())) else '{}'::jsonb end
      || case when p_pagar_na_entrega then jsonb_build_object('a_receber', true) else '{}'::jsonb end
    where id = v_pedido_id;
  -- o gatilho de status baixa o estoque
  update pedidos set status = case when p_entregue then 'retirado' else 'em_preparo' end,
    pronto_estimado_em = case when p_entregue then null else now() + make_interval(mins => coalesce(v_prep, 20) + coalesce((select entrega_acrescimo_min from loja_config where loja_id = p_loja_id and p_entrega is not null), 0)) end,
    atualizado_em = now() where id = v_pedido_id;

  insert into caixa_movimentos (loja_id, sessao_id, tipo, forma, valor, pedido_id, criado_por)
  select p_loja_id, s, 'venda', x->>'forma', round((x->>'valor')::numeric, 2), v_pedido_id, auth.uid()
  from jsonb_array_elements(p_pagamentos) x where x->>'forma' <> 'fiado' and not coalesce(p_pagar_na_entrega, false);
  if v_fiado > 0 then
    insert into fiado_lancamentos (loja_id, cliente_id, pedido_id, valor) values (p_loja_id, p_cliente_fiado, v_pedido_id, v_fiado);
  end if;
  return jsonb_build_object('id', v_pedido_id, 'total', v_total, 'troco', v_troco);
end $$;

revoke all on function balcao_vender(uuid,uuid,jsonb,jsonb,numeric,text,uuid,boolean,numeric,text,numeric,jsonb,numeric,numeric,text,boolean) from public, anon, authenticated;
grant execute on function balcao_vender(uuid,uuid,jsonb,jsonb,numeric,text,uuid,boolean,numeric,text,numeric,jsonb,numeric,numeric,text,boolean) to authenticated;

-- dinheiro do pedido "paga na entrega": entra no caixa aberto quando o entregador volta
create function balcao_receber(p_pedido_id uuid) returns void language plpgsql security definer set search_path = public as $$
declare v record; s uuid;
begin
  select loja_id, status, origem_dados into v from pedidos where id = p_pedido_id and origem = 'balcao' for update;
  if not found or not coalesce(is_admin_da_loja(v.loja_id), false) then raise exception 'Venda não encontrada.'; end if;
  if v.status = 'cancelado' then raise exception 'Esta venda foi cancelada.'; end if;
  if not coalesce((v.origem_dados->>'a_receber')::boolean, false) then return; end if;
  s := _caixa_aberto(v.loja_id);
  insert into caixa_movimentos (loja_id, sessao_id, tipo, forma, valor, pedido_id, criado_por)
  select v.loja_id, s, 'venda', x->>'forma', round((x->>'valor')::numeric, 2), p_pedido_id, auth.uid()
  from jsonb_array_elements(v.origem_dados->'pagamentos') x;
  update pedidos set origem_dados = origem_dados || jsonb_build_object('a_receber', false), atualizado_em = now() where id = p_pedido_id;
end $$;
revoke all on function balcao_receber(uuid) from public, anon, authenticated;
grant execute on function balcao_receber(uuid) to authenticated;

notify pgrst, 'reload schema';
