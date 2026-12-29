-- Aplicada em 29/12/2026 (produção, projeto "Trailer Vila Mackenzie").
-- Relatório TeiFood x BigDim (29/12/2026), item 9: flags por promoção — "pode usar cupom"
-- (bloqueia cupom/código/cashback no pedido que tem item em promoção) e "frete grátis"
-- (zera a taxa de entrega quando o carrinho tem item de uma promoção assim marcada).

alter table promocoes add column permite_cupom boolean not null default true;
alter table promocoes add column frete_gratis boolean not null default false;

-- true se algum item do pedido veio de uma promoção que não permite cupom
create or replace function public._promocao_bloqueia_cupom(p_pedido_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  select exists (
    select 1 from pedido_item_promocoes pip join promocoes pr on pr.id = pip.promocao_id
    where pip.pedido_id = p_pedido_id and not pr.permite_cupom
  );
$function$;

-- igual a antes + zera a taxa de entrega quando a promoção vinculada é frete grátis
create or replace function public._promocao_vincular_item()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_loja uuid;
  v_categoria text;
  v_promo promocoes%rowtype;
  v_custo numeric(10,2);
begin
  if new.produto_id is null or new.preco_original is null or new.preco_no_momento >= new.preco_original then
    return null;
  end if;
  begin
    select loja_id into v_loja from pedidos where id = new.pedido_id and origem = 'proprio';
    if v_loja is null then return null; end if;
    select categoria into v_categoria from produtos where id = new.produto_id and loja_id = v_loja;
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
    if v_promo.frete_gratis then
      update pedidos set valor_total = valor_total - taxa_entrega, taxa_entrega = 0
        where id = new.pedido_id and taxa_entrega > 0;
    end if;
  exception when others then
    raise warning 'promocao_vincular_item: %', sqlerrm;
  end;
  return null;
end $function$;

create or replace function public.cupom_aplicar(p_pedido_id uuid, p_cupom_id uuid)
 RETURNS numeric
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare p record; c cupons%rowtype; v_base numeric(10,2); v_desc numeric(10,2);
begin
  select loja_id, cliente_id, valor_total, cupom_desconto, status into p from pedidos where id = p_pedido_id for update;
  if not found or p.status <> 'aguardando_pagamento' or p.cupom_desconto > 0 then return 0; end if;
  if _promocao_bloqueia_cupom(p_pedido_id) then return 0; end if;
  select * into c from cupons where id = p_cupom_id for update;
  if not found or c.loja_id <> p.loja_id or c.cliente_id is distinct from p.cliente_id or c.expira_em <= now() or not _cupom_livre(c.pedido_id) then return 0; end if;
  select coalesce(sum(preco_no_momento * quantidade), 0) into v_base from pedido_itens
    where pedido_id = p_pedido_id and preco_no_momento >= coalesce(preco_original, preco_no_momento);
  if v_base < c.minimo_produtos then return 0; end if;
  v_desc := least(c.valor, v_base, p.valor_total - 1);
  if v_desc <= 0 then return 0; end if;
  if c.pedido_id is not null and not cupom_soltar(c.pedido_id)
     and not exists (select 1 from pedidos where id = c.pedido_id and status = 'cancelado') then
    return 0;
  end if;
  update cupons set pedido_id = p_pedido_id where id = c.id;
  update pedidos set valor_total = valor_total - v_desc, cupom_desconto = v_desc where id = p_pedido_id;
  return v_desc;
end $function$;

create or replace function public.cashback_aplicar(p_pedido_id uuid)
 RETURNS numeric
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare p record; v_base numeric(10,2); v_desc numeric(10,2); v_velho uuid;
begin
  select loja_id, cliente_id, valor_total, cupom_desconto, status into p from pedidos where id = p_pedido_id for update;
  if not found or p.cliente_id is null or p.status <> 'aguardando_pagamento' or p.cupom_desconto > 0 then return 0; end if;
  if _promocao_bloqueia_cupom(p_pedido_id) then return 0; end if;
  perform pg_advisory_xact_lock(hashtextextended('cashback' || p.loja_id::text || p.cliente_id::text, 0));
  for v_velho in select u.pedido_id from cashback_usos u
    where u.loja_id = p.loja_id and u.cliente_id = p.cliente_id and u.pedido_id <> p_pedido_id and _cupom_livre(u.pedido_id) loop
    perform cupom_soltar(v_velho);
  end loop;
  select coalesce(sum(preco_no_momento * quantidade), 0) into v_base from pedido_itens where pedido_id = p_pedido_id;
  v_desc := least(_cashback_saldo(p.loja_id, p.cliente_id), v_base, p.valor_total - 1);
  if v_desc <= 0 then return 0; end if;
  insert into cashback_usos (pedido_id, loja_id, cliente_id) values (p_pedido_id, p.loja_id, p.cliente_id) on conflict (pedido_id) do nothing;
  update pedidos set valor_total = valor_total - v_desc, cupom_desconto = v_desc where id = p_pedido_id;
  return v_desc;
end $function$;

create or replace function public.cupom_codigo_aplicar(p_pedido_id uuid, p_codigo text)
 RETURNS numeric
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare p record; c cupom_codigos%rowtype; v_base numeric(10,2); v_desc numeric(10,2); v_velho uuid;
begin
  select loja_id, cliente_id, valor_total, cupom_desconto, status, tipo_entrega, taxa_entrega into p from pedidos where id = p_pedido_id for update;
  if not found or p.cliente_id is null or p.status <> 'aguardando_pagamento' or p.cupom_desconto > 0 then return 0; end if;
  if _promocao_bloqueia_cupom(p_pedido_id) then return 0; end if;
  select * into c from cupom_codigos where loja_id = p.loja_id and codigo = upper(trim(p_codigo)) for update;
  if not found or _cupom_codigo_recusa(c, p.cliente_id) is not null then return 0; end if;
  select coalesce(sum(preco_no_momento * quantidade), 0) into v_base from pedido_itens
    where pedido_id = p_pedido_id and (c.tipo = 'frete' or preco_no_momento >= coalesce(preco_original, preco_no_momento));
  if v_base < c.minimo_produtos then return 0; end if;
  if c.tipo = 'frete' then
    v_desc := case when p.tipo_entrega = 'entrega' then coalesce(p.taxa_entrega, 0) else 0 end;
  elsif c.tipo = 'brinde' then
    select min(least(
        preco_no_momento - coalesce((select sum((o->>'preco')::numeric * coalesce((o->>'quantidade')::int, 1)) from jsonb_array_elements(coalesce(opcoes, '[]'::jsonb)) o), 0),
        (select min(t.preco) from produto_tamanhos t where t.produto_id = c.produto_id))) into v_desc from pedido_itens
      where pedido_id = p_pedido_id and produto_id = c.produto_id and preco_no_momento >= coalesce(preco_original, preco_no_momento);
  else
    v_desc := least(case when c.tipo = 'valor' then c.valor else round(v_base * c.valor / 100, 2) end, v_base);
  end if;
  v_desc := least(coalesce(v_desc, 0), p.valor_total - 1);
  if v_desc <= 0 then return 0; end if;
  for v_velho in select u.pedido_id from cupom_codigo_usos u where u.codigo_id = c.id and u.pedido_id <> p_pedido_id and _cupom_livre(u.pedido_id) loop
    perform cupom_soltar(v_velho);
  end loop;
  if _cupom_codigo_recusa(c, p.cliente_id) is not null then return 0; end if;
  insert into cupom_codigo_usos (pedido_id, codigo_id, cliente_id) values (p_pedido_id, c.id, p.cliente_id)
    on conflict (pedido_id) do update set codigo_id = excluded.codigo_id, criado_em = now();
  update pedidos set valor_total = valor_total - v_desc, cupom_desconto = v_desc where id = p_pedido_id;
  return v_desc;
end $function$;
