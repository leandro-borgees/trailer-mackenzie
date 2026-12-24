-- Cupom com código criado pelo lojista. Depende de 2027-01-01_cupom_fidelidade (pedidos.cupom_desconto, _cupom_livre, cupom_soltar).
-- O desconto entra DEPOIS de o pedido ser criado, como em cupom_aplicar. _criar_pedido_core não muda.
create table cupom_codigos (
  id uuid primary key default gen_random_uuid(),
  loja_id uuid not null references lojas(id) on delete cascade,
  codigo text not null check (codigo ~ '^[A-Z0-9]{3,20}$'),
  tipo text not null check (tipo in ('valor', 'percentual')),
  valor numeric(10,2) not null check (valor > 0 and valor <= 500),
  minimo_produtos numeric(10,2) not null default 0 check (minimo_produtos >= 0),
  expira_em timestamptz not null,
  limite_total int check (limite_total > 0),
  limite_por_cliente int not null default 1 check (limite_por_cliente between 1 and 100),
  ativo boolean not null default true,
  criado_em timestamptz not null default now(),
  unique (loja_id, codigo),
  check (tipo = 'valor' or (valor = trunc(valor) and valor <= 90))
);
-- um uso por pedido; só conta enquanto o pedido segura o desconto
create table cupom_codigo_usos (
  pedido_id uuid primary key references pedidos(id) on delete cascade,
  codigo_id uuid not null references cupom_codigos(id) on delete cascade,
  cliente_id uuid not null,
  criado_em timestamptz not null default now()
);
create index cupom_codigo_usos_codigo on cupom_codigo_usos (codigo_id, cliente_id);

alter table cupom_codigos enable row level security;
alter table cupom_codigo_usos enable row level security;
create policy cupom_codigos_admin on cupom_codigos for all to authenticated
  using (is_admin_da_loja(loja_id)) with check (is_admin_da_loja(loja_id));
create policy cupom_codigo_usos_admin on cupom_codigo_usos for select to authenticated
  using (exists (select 1 from cupom_codigos c where c.id = codigo_id and is_admin_da_loja(c.loja_id)));
revoke all on cupom_codigos, cupom_codigo_usos from anon, authenticated;
-- sem delete: desativar mantém o histórico
grant select, insert, update on cupom_codigos to authenticated;
grant select on cupom_codigo_usos to authenticated;
grant all on cupom_codigos, cupom_codigo_usos to service_role;

-- null = pode usar; senão o motivo, em texto para o cliente
create function _cupom_codigo_recusa(c cupom_codigos, p_cliente_id uuid) returns text
language plpgsql stable security definer set search_path = public as $$
declare v_total int; v_cliente int;
begin
  if c.id is null or not c.ativo then return 'Cupom não encontrado.'; end if;
  if c.expira_em <= now() then return 'Este cupom venceu.'; end if;
  select count(*), count(*) filter (where u.cliente_id = p_cliente_id) into v_total, v_cliente
    from cupom_codigo_usos u join pedidos p on p.id = u.pedido_id
    where u.codigo_id = c.id and p.cupom_desconto > 0 and not _cupom_livre(u.pedido_id);
  if v_cliente >= c.limite_por_cliente then return 'Você já usou este cupom.'; end if;
  if v_total >= c.limite_total then return 'Este cupom esgotou.'; end if;
  return null;
end $$;

create function cupom_codigo_consultar(p_loja_id uuid, p_codigo text, p_cliente_id uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare c cupom_codigos%rowtype; v_recusa text;
begin
  select * into c from cupom_codigos where loja_id = p_loja_id and codigo = upper(trim(p_codigo));
  v_recusa := _cupom_codigo_recusa(c, p_cliente_id);
  if v_recusa is not null then return jsonb_build_object('erro', v_recusa); end if;
  return jsonb_build_object('id', c.id, 'codigo', c.codigo, 'tipo', c.tipo, 'valor', c.valor, 'minimo', c.minimo_produtos, 'expira_em', c.expira_em);
end $$;

-- devolve o desconto aplicado (0 = não aplicou). Mesmas regras de cupom_aplicar: um cupom por pedido,
-- só itens a preço cheio, nunca no frete e sobra ao menos R$ 1.
create function cupom_codigo_aplicar(p_pedido_id uuid, p_codigo text) returns numeric
language plpgsql security definer set search_path = public as $$
declare p record; c cupom_codigos%rowtype; v_base numeric(10,2); v_desc numeric(10,2); v_velho uuid;
begin
  select loja_id, cliente_id, valor_total, cupom_desconto, status into p from pedidos where id = p_pedido_id for update;
  if not found or p.cliente_id is null or p.status <> 'aguardando_pagamento' or p.cupom_desconto > 0 then return 0; end if;
  -- a trava do código serializa a contagem dos limites
  select * into c from cupom_codigos where loja_id = p.loja_id and codigo = upper(trim(p_codigo)) for update;
  if not found or _cupom_codigo_recusa(c, p.cliente_id) is not null then return 0; end if;
  select coalesce(sum(preco_no_momento * quantidade), 0) into v_base from pedido_itens
    where pedido_id = p_pedido_id and preco_no_momento >= coalesce(preco_original, preco_no_momento);
  if v_base < c.minimo_produtos then return 0; end if;
  v_desc := least(case when c.tipo = 'valor' then c.valor else round(v_base * c.valor / 100, 2) end, v_base, p.valor_total - 1);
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

revoke all on function _cupom_codigo_recusa(cupom_codigos, uuid) from public, anon, authenticated;
revoke all on function cupom_codigo_consultar(uuid, text, uuid), cupom_codigo_aplicar(uuid, text) from public, anon, authenticated;
grant execute on function cupom_codigo_consultar(uuid, text, uuid), cupom_codigo_aplicar(uuid, text) to service_role;
