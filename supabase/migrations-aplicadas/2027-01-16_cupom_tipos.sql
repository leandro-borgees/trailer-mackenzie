-- Cupom com código: além de valor e percentual, frete grátis e brinde; só na primeira compra; e aparecer no cardápio.
-- O desconto continua entrando em pedidos.cupom_desconto, depois de o pedido ser criado (ver 2027-01-06).
alter table cupom_codigos
  add column produto_id uuid references produtos(id) on delete cascade,
  add column so_primeira_compra boolean not null default false,
  add column no_cardapio boolean not null default false;
alter table cupom_codigos drop constraint cupom_codigos_tipo_check, drop constraint cupom_codigos_valor_check, drop constraint cupom_codigos_check;
alter table cupom_codigos
  add constraint cupom_codigos_tipo_check check (tipo in ('valor', 'percentual', 'frete', 'brinde')),
  add constraint cupom_codigos_valor_check check (valor >= 0 and valor <= 500 and (tipo not in ('valor', 'percentual') or valor > 0)),
  add constraint cupom_codigos_check check (tipo <> 'percentual' or (valor = trunc(valor) and valor <= 90)),
  add constraint cupom_codigos_brinde_check check ((tipo = 'brinde') = (produto_id is not null));

create or replace function _cupom_codigo_recusa(c cupom_codigos, p_cliente_id uuid) returns text
language plpgsql stable security definer set search_path = public as $$
declare v_total int; v_cliente int;
begin
  if c.id is null or not c.ativo then return 'Cupom não encontrado.'; end if;
  if c.expira_em <= now() then return 'Este cupom venceu.'; end if;
  if c.so_primeira_compra and exists (select 1 from pedidos where loja_id = c.loja_id and cliente_id = p_cliente_id
      and status not in ('cancelado', 'aguardando_pagamento')) then
    return 'Cupom só para a primeira compra.';
  end if;
  select count(*), count(*) filter (where u.cliente_id = p_cliente_id) into v_total, v_cliente
    from cupom_codigo_usos u join pedidos p on p.id = u.pedido_id
    where u.codigo_id = c.id and p.cupom_desconto > 0 and not _cupom_livre(u.pedido_id);
  if v_cliente >= c.limite_por_cliente then return 'Você já usou este cupom.'; end if;
  if v_total >= c.limite_total then return 'Este cupom esgotou.'; end if;
  return null;
end $$;

create or replace function cupom_codigo_consultar(p_loja_id uuid, p_codigo text, p_cliente_id uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare c cupom_codigos%rowtype; v_recusa text;
begin
  select * into c from cupom_codigos where loja_id = p_loja_id and codigo = upper(trim(p_codigo));
  v_recusa := _cupom_codigo_recusa(c, p_cliente_id);
  if v_recusa is not null then return jsonb_build_object('erro', v_recusa); end if;
  return jsonb_build_object('id', c.id, 'codigo', c.codigo, 'tipo', c.tipo, 'valor', c.valor, 'minimo', c.minimo_produtos, 'expira_em', c.expira_em,
    'produto_id', c.produto_id, 'produto', (select nome from produtos where id = c.produto_id));
end $$;

create or replace function cupom_codigo_aplicar(p_pedido_id uuid, p_codigo text) returns numeric
language plpgsql security definer set search_path = public as $$
declare p record; c cupom_codigos%rowtype; v_base numeric(10,2); v_desc numeric(10,2); v_velho uuid;
begin
  select loja_id, cliente_id, valor_total, cupom_desconto, status, tipo_entrega, taxa_entrega into p from pedidos where id = p_pedido_id for update;
  if not found or p.cliente_id is null or p.status <> 'aguardando_pagamento' or p.cupom_desconto > 0 then return 0; end if;
  -- a trava do código serializa a contagem dos limites
  select * into c from cupom_codigos where loja_id = p.loja_id and codigo = upper(trim(p_codigo)) for update;
  if not found or _cupom_codigo_recusa(c, p.cliente_id) is not null then return 0; end if;
  -- frete grátis não mexe no preço dos produtos: o mínimo conta também o que está em promoção
  select coalesce(sum(preco_no_momento * quantidade), 0) into v_base from pedido_itens
    where pedido_id = p_pedido_id and (c.tipo = 'frete' or preco_no_momento >= coalesce(preco_original, preco_no_momento));
  if v_base < c.minimo_produtos then return 0; end if;
  if c.tipo = 'frete' then
    v_desc := case when p.tipo_entrega = 'entrega' then coalesce(p.taxa_entrega, 0) else 0 end;
  elsif c.tipo = 'brinde' then
    select min(preco_no_momento) into v_desc from pedido_itens
      where pedido_id = p_pedido_id and produto_id = c.produto_id and preco_no_momento >= coalesce(preco_original, preco_no_momento);
  else
    v_desc := least(case when c.tipo = 'valor' then c.valor else round(v_base * c.valor / 100, 2) end, v_base);
  end if;
  v_desc := least(coalesce(v_desc, 0), p.valor_total - 1);
  if v_desc <= 0 then return 0; end if;
  -- pagamento abandonado que liberou o uso volta ao valor cheio, como no cupom de fidelidade
  for v_velho in select u.pedido_id from cupom_codigo_usos u where u.codigo_id = c.id and u.pedido_id <> p_pedido_id and _cupom_livre(u.pedido_id) loop
    perform cupom_soltar(v_velho);
  end loop;
  -- o pedido antigo pode ter sido pago no meio do caminho: aí ele não solta e o limite vale
  if _cupom_codigo_recusa(c, p.cliente_id) is not null then return 0; end if;
  insert into cupom_codigo_usos (pedido_id, codigo_id, cliente_id) values (p_pedido_id, c.id, p.cliente_id)
    on conflict (pedido_id) do update set codigo_id = excluded.codigo_id, criado_em = now();
  update pedidos set valor_total = valor_total - v_desc, cupom_desconto = v_desc where id = p_pedido_id;
  return v_desc;
end $$;
