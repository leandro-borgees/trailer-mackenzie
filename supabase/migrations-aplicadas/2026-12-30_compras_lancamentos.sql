-- Compras e fornecedores + contas a pagar/receber (despesas e receitas lançadas à mão). Só acrescenta.
-- O saldo de estoque/ingrediente só muda por compra_receber, que grava o movimento auditável.
begin;

create table fornecedores (
  id uuid primary key default gen_random_uuid(),
  loja_id uuid not null references lojas(id) on delete cascade,
  nome text not null check (length(trim(nome)) between 1 and 120),
  contato text check (length(contato) <= 120),
  prazo_dias integer check (prazo_dias between 0 and 365),
  ativo boolean not null default true,
  criado_em timestamptz not null default now(),
  unique (id, loja_id)
);

create table compras (
  id uuid primary key,
  loja_id uuid not null references lojas(id) on delete cascade,
  fornecedor_id uuid,
  data date not null,
  referencia text check (length(referencia) <= 120),
  status text not null default 'rascunho' check (status in ('rascunho','recebida','cancelada')),
  recebida_em timestamptz,
  recebida_por uuid,
  criado_em timestamptz not null default now(),
  unique (id, loja_id),
  foreign key (fornecedor_id, loja_id) references fornecedores (id, loja_id)
);
create index idx_compras_loja on compras (loja_id, data desc);

create table compra_itens (
  id uuid primary key default gen_random_uuid(),
  compra_id uuid not null,
  loja_id uuid not null,
  ingrediente_id uuid references ingredientes(id) on delete restrict,
  produto_id uuid references produtos(id) on delete restrict,
  quantidade numeric(14,3) not null check (quantidade > 0),
  unidade text not null check (unidade in ('g','kg','ml','L','un')),
  custo_total numeric(12,2) check (custo_total >= 0),
  check ((ingrediente_id is null) <> (produto_id is null)),
  foreign key (compra_id, loja_id) references compras (id, loja_id) on delete cascade
);
create index idx_compra_itens_compra on compra_itens (compra_id);
create index idx_compra_itens_loja on compra_itens (loja_id);

create table lancamentos (
  id uuid primary key default gen_random_uuid(),
  loja_id uuid not null references lojas(id) on delete cascade,
  tipo text not null check (tipo in ('despesa','receita')),
  categoria text not null check (length(trim(categoria)) between 1 and 60),
  descricao text not null check (length(trim(descricao)) between 1 and 160),
  valor numeric(12,2) not null check (valor > 0),
  vencimento date not null,
  pago_em date,
  cancelado_em timestamptz,
  compra_id uuid unique,
  criado_por uuid default auth.uid(),
  criado_em timestamptz not null default now(),
  foreign key (compra_id, loja_id) references compras (id, loja_id)
);
create index idx_lancamentos_loja on lancamentos (loja_id, vencimento);

alter table fornecedores enable row level security;
alter table compras enable row level security;
alter table compra_itens enable row level security;
alter table lancamentos enable row level security;
revoke all on fornecedores, compras, compra_itens, lancamentos from anon, authenticated;
grant select, insert, update on fornecedores, lancamentos to authenticated;
grant select on compras, compra_itens to authenticated;
create policy fornecedores_admin on fornecedores for all to authenticated using (is_admin_da_loja(loja_id)) with check (is_admin_da_loja(loja_id));
create policy lancamentos_admin on lancamentos for all to authenticated using (is_admin_da_loja(loja_id)) with check (is_admin_da_loja(loja_id));
create policy compras_admin on compras for select to authenticated using (is_admin_da_loja(loja_id));
create policy compra_itens_admin on compra_itens for select to authenticated using (is_admin_da_loja(loja_id));

-- Cria ou substitui um rascunho. O id vem do painel: reenviar não duplica.
create function compra_salvar(p_loja_id uuid, p_id uuid, p_fornecedor_id uuid, p_data date, p_referencia text, p_itens jsonb)
returns uuid language plpgsql security definer set search_path to 'public' as $$
declare
  v compras%rowtype;
  i jsonb;
  v_ing uuid;
  v_prod uuid;
begin
  if not coalesce(is_admin_da_loja(p_loja_id), false) then raise exception 'Sem acesso a esta loja.'; end if;
  if p_id is null or p_data is null then raise exception 'Informe a data da compra.'; end if;
  if jsonb_typeof(p_itens) is distinct from 'array' or jsonb_array_length(p_itens) not between 1 and 100 then
    raise exception 'A compra precisa ter de 1 a 100 itens.';
  end if;
  if p_fornecedor_id is not null and not exists (select 1 from fornecedores where id = p_fornecedor_id and loja_id = p_loja_id) then
    raise exception 'Fornecedor não encontrado.';
  end if;

  insert into compras (id, loja_id, fornecedor_id, data, referencia)
  values (p_id, p_loja_id, p_fornecedor_id, p_data, nullif(left(trim(p_referencia), 120), ''))
  on conflict (id) do nothing;
  select * into v from compras where id = p_id for update;
  if v.loja_id <> p_loja_id then raise exception 'Compra não encontrada.'; end if;
  if v.status <> 'rascunho' then raise exception 'Só um rascunho pode ser alterado.'; end if;
  update compras set fornecedor_id = p_fornecedor_id, data = p_data, referencia = nullif(left(trim(p_referencia), 120), '') where id = p_id;

  delete from compra_itens where compra_id = p_id;
  for i in select * from jsonb_array_elements(p_itens) loop
    v_ing := nullif(i->>'ingrediente_id', '')::uuid;
    v_prod := nullif(i->>'produto_id', '')::uuid;
    if v_ing is not null and not exists (select 1 from ingredientes where id = v_ing and loja_id = p_loja_id and ativo and _insumo_fator(i->>'unidade', base) is not null) then
      raise exception 'Ingrediente inválido ou unidade incompatível.';
    end if;
    if v_prod is not null then
      if i->>'unidade' <> 'un' or (i->>'quantidade')::numeric <> trunc((i->>'quantidade')::numeric) then
        raise exception 'Produto pronto entra em unidades inteiras.';
      end if;
      if not exists (select 1 from estoque_produtos where produto_id = v_prod and loja_id = p_loja_id and ativo) then
        raise exception 'Produto sem controle de estoque.';
      end if;
    end if;
    insert into compra_itens (compra_id, loja_id, ingrediente_id, produto_id, quantidade, unidade, custo_total)
    values (p_id, p_loja_id, v_ing, v_prod, (i->>'quantidade')::numeric, i->>'unidade', nullif(i->>'custo_total', '')::numeric);
  end loop;
  return p_id;
end $$;

-- Dá entrada no estoque uma única vez (a segunda chamada não faz nada).
create function compra_receber(p_id uuid, p_atualizar_custo boolean, p_vencimento date, p_pago boolean)
returns void language plpgsql security definer set search_path to 'public' as $$
declare
  v compras%rowtype;
  r record;
  v_qtd numeric(14,3);
  v_saldo numeric(14,3);
  v_saldo_un integer;
  v_total numeric(12,2);
  v_nome text;
begin
  select * into v from compras where id = p_id for update;
  if not found or not coalesce(is_admin_da_loja(v.loja_id), false) then raise exception 'Compra não encontrada.'; end if;
  if v.status = 'recebida' then return; end if;
  if v.status <> 'rascunho' then raise exception 'Compra cancelada não pode ser recebida.'; end if;

  -- mesma ordem de trava do checkout: produtos e ingredientes em ordem de id
  for r in select * from compra_itens where compra_id = p_id order by produto_id, ingrediente_id, id loop
    if r.ingrediente_id is not null then
      select saldo, _insumo_fator(r.unidade, base) * r.quantidade into v_saldo, v_qtd from ingredientes where id = r.ingrediente_id and ativo for update;
      if not found or v_qtd is null then raise exception 'Um ingrediente desta compra foi removido ou mudou de unidade.'; end if;
      update ingredientes set saldo = saldo + v_qtd,
        custo = case when p_atualizar_custo and r.custo_total is not null then r.custo_total / v_qtd else custo end
      where id = r.ingrediente_id returning saldo into v_saldo;
      insert into ingrediente_movimentos (loja_id, ingrediente_id, tipo, delta, saldo_depois, motivo, usuario_id, chave)
      values (v.loja_id, r.ingrediente_id, 'entrada', v_qtd, v_saldo, 'Compra' || coalesce(' ' || v.referencia, ''), auth.uid(), r.id);
    else
      update estoque_produtos set saldo = saldo + r.quantidade::integer where produto_id = r.produto_id and loja_id = v.loja_id and ativo returning saldo into v_saldo_un;
      if not found then raise exception 'Um produto desta compra deixou de controlar estoque.'; end if;
      insert into estoque_movimentos (loja_id, produto_id, tipo, delta, saldo_depois, motivo, usuario_id, chave)
      values (v.loja_id, r.produto_id, 'entrada', r.quantidade::integer, v_saldo_un, 'Compra' || coalesce(' ' || v.referencia, ''), auth.uid(), r.id);
    end if;
  end loop;

  update compras set status = 'recebida', recebida_em = now(), recebida_por = auth.uid() where id = p_id;

  select sum(custo_total) into v_total from compra_itens where compra_id = p_id;
  if p_vencimento is not null and coalesce(v_total, 0) > 0 then
    select nome into v_nome from fornecedores where id = v.fornecedor_id;
    insert into lancamentos (loja_id, tipo, categoria, descricao, valor, vencimento, pago_em, compra_id)
    values (v.loja_id, 'despesa', 'Insumos e mercadorias', left('Compra' || coalesce(' de ' || v_nome, '') || coalesce(' ' || v.referencia, ''), 160),
            v_total, p_vencimento, case when p_pago then p_vencimento end, p_id);
  end if;
end $$;

create function compra_cancelar(p_id uuid) returns void
language plpgsql security definer set search_path to 'public' as $$
declare v compras%rowtype;
begin
  select * into v from compras where id = p_id for update;
  if not found or not coalesce(is_admin_da_loja(v.loja_id), false) then raise exception 'Compra não encontrada.'; end if;
  if v.status = 'recebida' then raise exception 'Compra já recebida: corrija o saldo por uma movimentação de estoque.'; end if;
  update compras set status = 'cancelada' where id = p_id;
end $$;

revoke all on function compra_salvar(uuid, uuid, uuid, date, text, jsonb) from public, anon;
revoke all on function compra_receber(uuid, boolean, date, boolean) from public, anon;
revoke all on function compra_cancelar(uuid) from public, anon;
grant execute on function compra_salvar(uuid, uuid, uuid, date, text, jsonb) to authenticated;
grant execute on function compra_receber(uuid, boolean, date, boolean) to authenticated;
grant execute on function compra_cancelar(uuid) to authenticated;
commit;
