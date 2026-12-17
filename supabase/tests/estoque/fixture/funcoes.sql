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

CREATE OR REPLACE FUNCTION public.atualizar_entrega_pedido(p_id uuid, p_entrega_status text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_loja uuid;
  v_tipo text;
  v_status text;
  v_entrega text;
  v_origem text;
  v_tipo_externo text;
  v_entregue_por text;
begin
  select loja_id, tipo_entrega, status, entrega_status, origem, origem_dados->>'tipo', origem_dados->>'entregue_por'
    into v_loja, v_tipo, v_status, v_entrega, v_origem, v_tipo_externo, v_entregue_por
    from pedidos where id = p_id;
  if v_loja is null then
    raise exception 'Pedido não encontrado';
  end if;
  if not is_admin_da_loja(v_loja) then
    raise exception 'Apenas o admin da loja pode alterar a entrega do pedido';
  end if;
  if not (v_tipo = 'entrega' or (v_origem = 'ifood' and v_tipo_externo = 'entrega' and v_entregue_por = 'MERCHANT')) then
    raise exception 'Este pedido não é de entrega.';
  end if;
  v_entrega := coalesce(v_entrega, 'aguardando_despacho');

  if p_entrega_status = 'a_caminho' then
    if v_status not in ('em_preparo', 'recebido', 'finalizado') or v_entrega <> 'aguardando_despacho' then
      raise exception 'Este pedido não pode sair para entrega agora.';
    end if;
    update pedidos set status = 'finalizado', entrega_status = 'a_caminho', atualizado_em = now() where id = p_id;
  elsif p_entrega_status = 'entregue' then
    if v_status <> 'finalizado' or v_entrega <> 'a_caminho' then
      raise exception 'O pedido precisa estar a caminho para ser marcado como entregue.';
    end if;
    update pedidos set status = 'retirado', entrega_status = 'entregue', atualizado_em = now() where id = p_id;
  else
    raise exception 'Andamento de entrega inválido: %', p_entrega_status;
  end if;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.atualizar_status_pedido(p_id uuid, p_novo_status text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_loja_id uuid;
  v_tempo_preparo int;
  v_acrescimo int;
begin
  select loja_id into v_loja_id from pedidos where id = p_id;
  if v_loja_id is null then
    raise exception 'Pedido não encontrado';
  end if;

  if not is_admin_da_loja(v_loja_id) then
    raise exception 'Apenas o admin da loja pode alterar o status do pedido';
  end if;
  if p_novo_status not in ('em_preparo','finalizado','retirado','cancelado') then
    raise exception 'Status inválido: %', p_novo_status;
  end if;

  if p_novo_status = 'em_preparo' then
    select tempo_preparo_minutos into v_tempo_preparo from loja_config where loja_id = v_loja_id;
    select case when tipo_entrega = 'entrega' then coalesce((select entrega_acrescimo_min from loja_config where loja_id = v_loja_id), 0) else 0 end
      into v_acrescimo from pedidos where id = p_id;
    update pedidos
    set status = p_novo_status,
        pronto_estimado_em = now() + make_interval(mins => coalesce(v_tempo_preparo, 20) + coalesce(v_acrescimo, 0)),
        atualizado_em = now()
    where id = p_id;
  else
    update pedidos set status = p_novo_status, atualizado_em = now() where id = p_id;
  end if;
end;
$function$
;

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

CREATE OR REPLACE FUNCTION public.criar_pedido(p_loja_id uuid, p_itens jsonb, p_gateway text DEFAULT 'pagbank'::text, p_metodo text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  return _criar_pedido_core(auth.uid(), p_loja_id, p_itens, p_gateway, p_metodo);
end;
$function$
;

CREATE OR REPLACE FUNCTION public.criar_pedido_entrega(p_cliente_id uuid, p_loja_id uuid, p_itens jsonb, p_gateway text, p_metodo text, p_entrega jsonb, p_taxa numeric, p_distancia numeric)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if p_entrega is null then
    raise exception 'Endereço de entrega ausente.';
  end if;
  return _criar_pedido_core(p_cliente_id, p_loja_id, p_itens, p_gateway, p_metodo, p_entrega, p_taxa, p_distancia);
end;
$function$
;

CREATE OR REPLACE FUNCTION public.horario_aberto(p_horario jsonb, p_uf text, p_agora timestamp with time zone DEFAULT now())
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public'
AS $function$
declare
  v_tz text;
  v_local timestamp;
  v_dia int;
  v_min int;
  v_h jsonb;
  e jsonb;
  v_abre int;
  v_fecha int;
  v_hora_re text := '^([01][0-9]|2[0-3]):[0-5][0-9]$';
begin
  v_tz := case upper(coalesce(p_uf, ''))
    when 'AC' then 'America/Rio_Branco'
    when 'AM' then 'America/Manaus'
    when 'RO' then 'America/Porto_Velho'
    when 'RR' then 'America/Boa_Vista'
    when 'MT' then 'America/Cuiaba'
    when 'MS' then 'America/Campo_Grande'
    else 'America/Sao_Paulo'
  end;
  v_local := p_agora at time zone v_tz;
  v_dia := extract(dow from v_local)::int;
  v_min := extract(hour from v_local)::int * 60 + extract(minute from v_local)::int;

  -- sem horário salvo o app assume o padrão (segunda a sábado, 18:00-23:00)
  if p_horario is null or jsonb_typeof(p_horario) <> 'array' then
    v_h := '[{"dia":1,"ativo":true,"abre":"18:00","fecha":"23:00"},{"dia":2,"ativo":true,"abre":"18:00","fecha":"23:00"},{"dia":3,"ativo":true,"abre":"18:00","fecha":"23:00"},{"dia":4,"ativo":true,"abre":"18:00","fecha":"23:00"},{"dia":5,"ativo":true,"abre":"18:00","fecha":"23:00"},{"dia":6,"ativo":true,"abre":"18:00","fecha":"23:00"}]'::jsonb;
  else
    v_h := p_horario;
  end if;

  for e in select x from jsonb_array_elements(v_h) x loop
    if jsonb_typeof(e) = 'object'
       and coalesce(e->>'dia', '') ~ '^[0-6]$'
       and (e->>'ativo') = 'true'
       and coalesce(e->>'abre', '') ~ v_hora_re
       and coalesce(e->>'fecha', '') ~ v_hora_re then
      v_abre := split_part(e->>'abre', ':', 1)::int * 60 + split_part(e->>'abre', ':', 2)::int;
      v_fecha := split_part(e->>'fecha', ':', 1)::int * 60 + split_part(e->>'fecha', ':', 2)::int;
      if (e->>'dia')::int = v_dia then
        if v_fecha > v_abre then
          if v_min >= v_abre and v_min < v_fecha then return true; end if;
        elsif v_min >= v_abre then
          return true;
        end if;
      end if;
      -- expediente de ontem que vira a noite
      if (e->>'dia')::int = (v_dia + 6) % 7 and v_fecha <= v_abre and v_min < v_fecha then
        return true;
      end if;
    end if;
  end loop;
  return false;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.ifood_atualizar_status(p_loja_id uuid, p_origem_pedido_id text, p_status text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_atual text;
  v_id uuid;
begin
  if p_status not in ('em_preparo', 'finalizado', 'retirado', 'cancelado') then
    raise exception 'Status inválido: %', p_status;
  end if;

  select id, status into v_id, v_atual from pedidos
    where loja_id = p_loja_id and origem = 'ifood' and origem_pedido_id = p_origem_pedido_id;
  if v_id is null or v_atual in ('retirado', 'cancelado') or v_atual = p_status then
    return false;
  end if;
  if p_status = 'em_preparo' and v_atual <> 'recebido' then
    return false;
  end if;

  update pedidos set status = p_status, atualizado_em = now() where id = v_id;
  return true;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.is_admin_da_loja(p_loja_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select
    coalesce((select is_super_admin from perfis where id = auth.uid()), false)
    or exists (select 1 from loja_admins where loja_id = p_loja_id and perfil_id = auth.uid());
$function$
;

CREATE OR REPLACE FUNCTION public.is_super_admin()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select coalesce((select is_super_admin from perfis where id = auth.uid()), false);
$function$
;

CREATE OR REPLACE FUNCTION public.loja_aberta_agora(p_loja_id uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  c loja_config%rowtype;
begin
  select * into c from loja_config where loja_id = p_loja_id;
  if not found then return true; end if;
  if not c.aberto then return false; end if;
  if not c.abertura_automatica then return true; end if;
  return horario_aberto(c.horario_funcionamento, c.endereco_uf, now());
end;
$function$
;

CREATE OR REPLACE FUNCTION public.percentual_promocao(p_loja_id uuid, p_produto_id uuid, p_categoria text)
 RETURNS numeric
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select coalesce(max(percentual), 0)
  from promocoes
  where loja_id = p_loja_id
    and ativa
    and (inicio is null or inicio <= now())
    and (fim is null or fim > now())
    and (
      (escopo = 'produto' and produto_id = p_produto_id)
      or (escopo = 'categoria' and categoria is not distinct from p_categoria)
    );
$function$
;

CREATE OR REPLACE FUNCTION public._apagar_rastreio_entrega()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if new.entrega_status is distinct from 'a_caminho' or new.status <> 'finalizado' then
    delete from entrega_rastreio where pedido_id = new.id;
  end if;
  return null;
end;
$function$
;

CREATE TRIGGER pedidos_apagar_rastreio AFTER UPDATE OF status, entrega_status ON public.pedidos FOR EACH ROW WHEN ((old.entrega_status = 'a_caminho'::text)) EXECUTE FUNCTION _apagar_rastreio_entrega();

CREATE OR REPLACE FUNCTION public.sincroniza_cliente_e_transacao_pedido()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if new.origem <> 'proprio' or new.cliente_id is null then
    return new;
  end if;

  if new.status = 'aguardando_pagamento' then
    return new;
  end if;

  insert into transacoes (pedido_id, loja_id, cliente_id, valor, gateway, metodo, status)
  values (new.id, new.loja_id, new.cliente_id, new.valor_total, new.pagamento_gateway, new.pagamento_metodo, new.status)
  on conflict (pedido_id) do update
    set valor = excluded.valor,
        gateway = excluded.gateway,
        metodo = excluded.metodo,
        status = excluded.status,
        atualizado_em = now();

  insert into clientes_loja (loja_id, cliente_id, pedidos, total_gasto, primeiro_pedido_em, ultimo_pedido_em)
  values (new.loja_id, new.cliente_id, 1, new.valor_total, new.criado_em, new.criado_em)
  on conflict (loja_id, cliente_id) do update
    set pedidos = (
          select count(*) from pedidos
          where loja_id = new.loja_id and cliente_id = new.cliente_id and status <> 'aguardando_pagamento'
        ),
        total_gasto = (
          select coalesce(sum(valor_total), 0) from pedidos
          where loja_id = new.loja_id and cliente_id = new.cliente_id and status <> 'aguardando_pagamento'
        ),
        ultimo_pedido_em = greatest(clientes_loja.ultimo_pedido_em, new.criado_em),
        atualizado_em = now();

  return new;
end;
$function$
;

CREATE TRIGGER trg_sincroniza_cliente_e_transacao AFTER INSERT OR UPDATE OF status ON public.pedidos FOR EACH ROW EXECUTE FUNCTION sincroniza_cliente_e_transacao_pedido();