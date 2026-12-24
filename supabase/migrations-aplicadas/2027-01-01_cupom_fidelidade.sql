-- Fidelidade: a cada N pedidos pagos pelo site e retirados em D dias, o cliente ganha um cupom.
-- O cupom entra DEPOIS de o pedido ser criado e antes da cobrança (cupom_aplicar, só service_role).
create table fidelidade_regras (
  loja_id uuid primary key references lojas(id) on delete cascade,
  ativa boolean not null default false,
  ativa_desde timestamptz not null default now(),
  pedidos int not null default 5 check (pedidos between 2 and 50),
  dias int not null default 30 check (dias between 1 and 365),
  valor numeric(10,2) not null default 25 check (valor > 0 and valor <= 500),
  validade_dias int not null default 30 check (validade_dias between 1 and 365),
  minimo_produtos numeric(10,2) not null default 30 check (minimo_produtos >= 0)
);
alter table fidelidade_regras enable row level security;
create policy fidelidade_regras_admin on fidelidade_regras for all to authenticated
  using (is_admin_da_loja(loja_id)) with check (is_admin_da_loja(loja_id));
revoke all on fidelidade_regras from anon, authenticated;
grant select, insert, update on fidelidade_regras to authenticated;
grant all on fidelidade_regras to service_role;

create table cupons (
  id uuid primary key default gen_random_uuid(),
  loja_id uuid not null references lojas(id) on delete cascade,
  cliente_id uuid not null,
  valor numeric(10,2) not null check (valor > 0),
  minimo_produtos numeric(10,2) not null default 0,
  expira_em timestamptz not null,
  pedido_id uuid references pedidos(id) on delete set null,
  criado_em timestamptz not null default now()
);
create index cupons_cliente on cupons (loja_id, cliente_id);
create unique index cupons_pedido on cupons (pedido_id) where pedido_id is not null;
create table fidelidade_contados (
  pedido_id uuid primary key references pedidos(id) on delete cascade,
  cupom_id uuid not null references cupons(id) on delete cascade
);
alter table cupons enable row level security;
alter table fidelidade_contados enable row level security;
create policy cupons_le on cupons for select to authenticated using (cliente_id = auth.uid() or is_admin_da_loja(loja_id));
revoke all on cupons, fidelidade_contados from anon, authenticated;
grant select on cupons to authenticated;
grant all on cupons, fidelidade_contados to service_role;

alter table pedidos add column cupom_desconto numeric(10,2) not null default 0;

-- ganha o cupom quando o pedido é retirado; nunca pode travar a retirada
create function _fidelidade_ao_retirar() returns trigger language plpgsql security definer set search_path = public as $$
declare r fidelidade_regras%rowtype; v_ids uuid[]; v_cupom uuid;
begin
  begin
    select * into r from fidelidade_regras where loja_id = new.loja_id and ativa;
    if not found then return new; end if;
    perform pg_advisory_xact_lock(hashtextextended(new.loja_id::text || new.cliente_id::text, 0));
    select array_agg(id) into v_ids from (
      select p.id from pedidos p
      where p.loja_id = new.loja_id and p.cliente_id = new.cliente_id and p.status = 'retirado'
        and p.criado_em >= greatest(now() - make_interval(days => r.dias), r.ativa_desde)
        and not exists (select 1 from fidelidade_contados c where c.pedido_id = p.id)
      order by p.criado_em limit r.pedidos
    ) x;
    if coalesce(array_length(v_ids, 1), 0) >= r.pedidos then
      insert into cupons (loja_id, cliente_id, valor, minimo_produtos, expira_em)
      values (new.loja_id, new.cliente_id, r.valor, r.minimo_produtos, now() + make_interval(days => r.validade_dias))
      returning id into v_cupom;
      insert into fidelidade_contados (pedido_id, cupom_id) select unnest(v_ids), v_cupom;
    end if;
  exception when others then
    raise warning 'fidelidade: %', sqlerrm;
  end;
  return new;
end $$;
revoke all on function _fidelidade_ao_retirar() from public, anon, authenticated;
create trigger pedidos_fidelidade after update of status on pedidos for each row
  when (new.status = 'retirado' and old.status is distinct from 'retirado' and new.cliente_id is not null)
  execute function _fidelidade_ao_retirar();

-- livre = nunca usado, preso em pedido cancelado, Pix não pago há mais de 20 min (vence em 15)
-- ou qualquer pagamento parado há mais de 3 dias. Cartão em análise segura o cupom.
create function _cupom_livre(p_pedido_id uuid) returns boolean language sql stable security definer set search_path = public as $$
  select p_pedido_id is null or exists (
    select 1 from pedidos p where p.id = p_pedido_id
      and (p.status = 'cancelado' or (p.status = 'aguardando_pagamento' and p.estoque_pendente_em is null
        and p.criado_em < now() - case when p.pagamento_metodo = 'pix' then interval '20 minutes' else interval '3 days' end)))
$$;
revoke all on function _cupom_livre(uuid) from public, anon, authenticated;

create function cupom_disponivel(p_loja_id uuid) returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', id, 'valor', valor, 'minimo', minimo_produtos, 'expira_em', expira_em)
  from cupons where loja_id = p_loja_id and cliente_id = auth.uid() and expira_em > now() and _cupom_livre(pedido_id)
  order by expira_em limit 1
$$;
revoke all on function cupom_disponivel(uuid) from public, anon, authenticated;
grant execute on function cupom_disponivel(uuid) to authenticated;

-- desfaz o desconto de um pedido ainda não pago e devolve o cupom; false = não soltou (ex.: foi pago)
create function cupom_soltar(p_pedido_id uuid) returns boolean language plpgsql security definer set search_path = public as $$
begin
  update pedidos set valor_total = valor_total + cupom_desconto, cupom_desconto = 0
    where id = p_pedido_id and status = 'aguardando_pagamento' and estoque_pendente_em is null and cupom_desconto > 0;
  if not found then return false; end if;
  update cupons set pedido_id = null where pedido_id = p_pedido_id;
  return true;
end $$;

-- devolve o desconto aplicado (0 = não aplicou). Não soma com promoção: só vale sobre itens a preço cheio.
create function cupom_aplicar(p_pedido_id uuid, p_cupom_id uuid) returns numeric language plpgsql security definer set search_path = public as $$
declare p record; c cupons%rowtype; v_base numeric(10,2); v_desc numeric(10,2);
begin
  select loja_id, cliente_id, valor_total, cupom_desconto, status into p from pedidos where id = p_pedido_id for update;
  if not found or p.status <> 'aguardando_pagamento' or p.cupom_desconto > 0 then return 0; end if;
  select * into c from cupons where id = p_cupom_id for update;
  if not found or c.loja_id <> p.loja_id or c.cliente_id is distinct from p.cliente_id or c.expira_em <= now() or not _cupom_livre(c.pedido_id) then return 0; end if;
  select coalesce(sum(preco_no_momento * quantidade), 0) into v_base from pedido_itens
    where pedido_id = p_pedido_id and preco_no_momento >= coalesce(preco_original, preco_no_momento);
  if v_base < c.minimo_produtos then return 0; end if;
  v_desc := least(c.valor, v_base, p.valor_total - 1);
  if v_desc <= 0 then return 0; end if;
  if c.pedido_id is not null and not cupom_soltar(c.pedido_id)
     and not exists (select 1 from pedidos where id = c.pedido_id and status = 'cancelado') then
    return 0; -- o pedido antigo foi pago enquanto isso
  end if;
  update cupons set pedido_id = p_pedido_id where id = c.id;
  update pedidos set valor_total = valor_total - v_desc, cupom_desconto = v_desc where id = p_pedido_id;
  return v_desc;
end $$;
revoke all on function cupom_soltar(uuid), cupom_aplicar(uuid, uuid) from public, anon, authenticated;
grant execute on function cupom_soltar(uuid), cupom_aplicar(uuid, uuid) to service_role;

create or replace view vw_pedidos_admin with (security_invoker = true) as
 SELECT id, cliente_id, status, valor_total, pagamento_gateway, pagamento_metodo, pagamento_referencia, criado_em, atualizado_em,
    loja_id, pronto_estimado_em, origem, origem_pedido_id, origem_codigo, cliente_nome_externo, cliente_celular_externo, origem_dados,
    tipo_entrega, endereco_entrega, distancia_km, taxa_entrega, entrega_status, entrega_dados, pronto_em, saiu_em, concluido_em,
    integracao_id, origem_nome, canal, cupom_desconto
   FROM pedidos
  WHERE status <> 'aguardando_pagamento'::text;
