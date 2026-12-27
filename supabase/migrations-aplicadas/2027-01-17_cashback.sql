-- Cashback: porcentagem dos produtos pagos volta como saldo quando o pedido é concluído.
-- O saldo não vence: é a soma dos créditos menos os usos que ainda seguram desconto num pedido.
create table cashback_regras (
  loja_id uuid primary key references lojas(id) on delete cascade,
  ativa boolean not null default false,
  percentual numeric(4,1) not null default 5 check (percentual between 0.5 and 30)
);
create table cashback_creditos (
  pedido_id uuid primary key references pedidos(id) on delete cascade,
  loja_id uuid not null references lojas(id) on delete cascade,
  cliente_id uuid not null,
  valor numeric(10,2) not null check (valor > 0),
  criado_em timestamptz not null default now()
);
create index cashback_creditos_cliente on cashback_creditos (loja_id, cliente_id);
create table cashback_usos (
  pedido_id uuid primary key references pedidos(id) on delete cascade,
  loja_id uuid not null references lojas(id) on delete cascade,
  cliente_id uuid not null,
  criado_em timestamptz not null default now()
);
create index cashback_usos_cliente on cashback_usos (loja_id, cliente_id);

alter table cashback_regras enable row level security;
alter table cashback_creditos enable row level security;
alter table cashback_usos enable row level security;
revoke all on cashback_regras, cashback_creditos, cashback_usos from anon, authenticated;
grant select, insert, update on cashback_regras to authenticated;
grant select on cashback_creditos to authenticated;
grant all on cashback_regras, cashback_creditos, cashback_usos to service_role;
create policy cashback_regras_admin on cashback_regras for all to authenticated
  using (is_admin_da_loja(loja_id)) with check (is_admin_da_loja(loja_id));
create policy cashback_creditos_admin on cashback_creditos for select to authenticated using (is_admin_da_loja(loja_id));

-- o desconto do pedido é o que foi gasto do saldo enquanto o pedido o segura
create function _cashback_saldo(p_loja_id uuid, p_cliente_id uuid) returns numeric language sql stable security definer set search_path = public as $$
  select greatest(0,
    coalesce((select sum(valor) from cashback_creditos where loja_id = p_loja_id and cliente_id = p_cliente_id), 0)
    - coalesce((select sum(p.cupom_desconto) from cashback_usos u join pedidos p on p.id = u.pedido_id
        where u.loja_id = p_loja_id and u.cliente_id = p_cliente_id and not _cupom_livre(u.pedido_id)), 0))
$$;
create function cashback_saldo(p_loja_id uuid) returns numeric language sql stable security definer set search_path = public as $$
  select _cashback_saldo(p_loja_id, auth.uid())
$$;

create function cashback_aplicar(p_pedido_id uuid) returns numeric language plpgsql security definer set search_path = public as $$
declare p record; v_base numeric(10,2); v_desc numeric(10,2); v_velho uuid;
begin
  select loja_id, cliente_id, valor_total, cupom_desconto, status into p from pedidos where id = p_pedido_id for update;
  if not found or p.cliente_id is null or p.status <> 'aguardando_pagamento' or p.cupom_desconto > 0 then return 0; end if;
  -- dois pedidos do mesmo cliente ao mesmo tempo não gastam o saldo duas vezes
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
end $$;

create function _cashback_ao_retirar() returns trigger language plpgsql security definer set search_path = public as $$
declare r cashback_regras%rowtype; v_itens numeric(10,2); v_pago numeric(10,2); v_valor numeric(10,2);
begin
  begin
    select * into r from cashback_regras where loja_id = new.loja_id and ativa;
    if not found then return new; end if;
    if exists (select 1 from auth.users where id = new.cliente_id and coalesce(is_anonymous, false)) then return new; end if;
    select coalesce(sum(preco_no_momento * quantidade), 0) into v_itens from pedido_itens where pedido_id = new.id;
    -- cupom de frete grátis já zerou a taxa: nesse caso o total é só produto
    v_pago := new.valor_total - case when exists (select 1 from cupom_codigo_usos u join cupom_codigos c on c.id = u.codigo_id
        where u.pedido_id = new.id and c.tipo = 'frete' and new.cupom_desconto > 0) then 0 else coalesce(new.taxa_entrega, 0) end;
    v_valor := floor(least(v_itens, v_pago) * r.percentual) / 100;
    if v_valor > 0 then
      insert into cashback_creditos (pedido_id, loja_id, cliente_id, valor) values (new.id, new.loja_id, new.cliente_id, v_valor)
        on conflict (pedido_id) do nothing;
    end if;
  exception when others then
    raise warning 'cashback: %', sqlerrm;
  end;
  return new;
end $$;
create trigger pedidos_cashback after update of status on pedidos for each row
  when (new.status = 'retirado' and old.status is distinct from 'retirado' and new.cliente_id is not null)
  execute function _cashback_ao_retirar();

revoke all on function _cashback_saldo(uuid, uuid), cashback_saldo(uuid), cashback_aplicar(uuid), _cashback_ao_retirar() from public, anon, authenticated;
grant execute on function cashback_saldo(uuid) to authenticated;
grant execute on function cashback_aplicar(uuid), _cashback_saldo(uuid, uuid) to service_role;
