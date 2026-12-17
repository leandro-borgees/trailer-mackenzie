-- Fase 8, parte A: ingredientes, movimentações, ficha técnica e modo de controle do produto.
-- Não toca no checkout: até a parte B ser aplicada, nada aqui reserva nem baixa em venda.
-- Sem begin/commit: aplicada por apply_migration, que já roda numa transação. Rollback ao lado.

set local lock_timeout = '5s';

create table ingredientes (
  id uuid primary key default gen_random_uuid(),
  loja_id uuid not null references lojas(id) on delete cascade,
  nome text not null check (length(trim(nome)) between 1 and 120),
  base text not null check (base in ('g','ml','un')),
  -- pode ficar negativo de propósito: venda externa já confirmada acima do saldo
  saldo numeric(14,3) not null default 0,
  minimo numeric(14,3) check (minimo >= 0),
  -- R$ por unidade base (R$ 25/kg = 0,025/g); nulo = não informado
  custo numeric(16,8) check (custo >= 0),
  ativo boolean not null default true,
  criado_em timestamptz not null default now()
);
create unique index uq_ingredientes_nome on ingredientes (loja_id, lower(trim(nome))) where ativo;

create table ingrediente_movimentos (
  id bigint generated always as identity primary key,
  loja_id uuid not null references lojas(id) on delete cascade,
  ingrediente_id uuid not null references ingredientes(id) on delete cascade,
  tipo text not null check (tipo in ('inicial','entrada','perda','ajuste','venda','retorno','perda_cancelamento')),
  delta numeric(14,3) not null,
  saldo_depois numeric(14,3) not null,
  motivo text not null,
  pedido_id uuid references pedidos(id) on delete cascade,
  usuario_id uuid,
  chave uuid,
  criado_em timestamptz not null default now()
);
create index idx_ingrediente_mov on ingrediente_movimentos (ingrediente_id, id desc);
create index idx_ingrediente_mov_loja on ingrediente_movimentos (loja_id);
create unique index uq_ingrediente_mov_pedido on ingrediente_movimentos (pedido_id, ingrediente_id, tipo) where pedido_id is not null;
create unique index uq_ingrediente_mov_resolucao on ingrediente_movimentos (pedido_id, ingrediente_id) where tipo in ('retorno','perda_cancelamento');
create unique index uq_ingrediente_mov_chave on ingrediente_movimentos (chave) where chave is not null;

create table ficha_linhas (
  id uuid primary key default gen_random_uuid(),
  loja_id uuid not null references lojas(id) on delete cascade,
  produto_id uuid not null references produtos(id) on delete cascade,
  tamanho_id uuid references produto_tamanhos(id) on delete cascade,
  opcao_id uuid references produto_opcoes(id) on delete cascade,
  ingrediente_id uuid not null references ingredientes(id) on delete cascade,
  quantidade numeric(14,3) not null check (quantidade > 0),
  check (tamanho_id is null or opcao_id is null)
);
create unique index uq_ficha_linhas on ficha_linhas
  (produto_id, coalesce(tamanho_id, '00000000-0000-0000-0000-000000000000'::uuid), coalesce(opcao_id, '00000000-0000-0000-0000-000000000000'::uuid), ingrediente_id);
create index idx_ficha_linhas_loja on ficha_linhas (loja_id);
create index idx_ficha_linhas_ingrediente on ficha_linhas (ingrediente_id);

-- ativa = o produto consome pela ficha. Ficha salva com ativa = false serve só pra ver o custo.
create table produto_ficha (
  produto_id uuid primary key references produtos(id) on delete cascade,
  loja_id uuid not null references lojas(id) on delete cascade,
  ativa boolean not null default false
);
create index idx_produto_ficha_loja on produto_ficha (loja_id);

-- composição usada por cada item de pedido, copiada na hora. É reserva enquanto o pedido aguarda
-- pagamento (dentro de expira_em) e é a fonte da baixa depois. Editar a ficha não mexe aqui.
create table pedido_item_insumos (
  pedido_item_id uuid not null references pedido_itens(id) on delete cascade,
  ingrediente_id uuid not null references ingredientes(id) on delete cascade,
  pedido_id uuid not null references pedidos(id) on delete cascade,
  loja_id uuid not null references lojas(id) on delete cascade,
  quantidade numeric(14,3) not null check (quantidade > 0),
  custo_unitario numeric(16,8),
  expira_em timestamptz not null,
  primary key (pedido_item_id, ingrediente_id)
);
create index idx_pedido_item_insumos_ingrediente on pedido_item_insumos (ingrediente_id);
create index idx_pedido_item_insumos_pedido on pedido_item_insumos (pedido_id);
create index idx_pedido_item_insumos_loja on pedido_item_insumos (loja_id);

alter table ingredientes enable row level security;
alter table ingrediente_movimentos enable row level security;
alter table ficha_linhas enable row level security;
alter table produto_ficha enable row level security;
alter table pedido_item_insumos enable row level security;

create policy "ingredientes: admin da loja le" on ingredientes for select using (is_admin_da_loja(loja_id));
create policy "ingrediente_movimentos: admin da loja le" on ingrediente_movimentos for select using (is_admin_da_loja(loja_id));
create policy "ficha_linhas: admin da loja le" on ficha_linhas for select using (is_admin_da_loja(loja_id));
create policy "produto_ficha: admin da loja le" on produto_ficha for select using (is_admin_da_loja(loja_id));
create policy "pedido_item_insumos: admin da loja le" on pedido_item_insumos for select using (is_admin_da_loja(loja_id));

-- só leitura pro admin da loja; toda escrita passa pelas funções abaixo
revoke all on ingredientes, ingrediente_movimentos, ficha_linhas, produto_ficha, pedido_item_insumos from anon, authenticated;
grant select on ingredientes, ingrediente_movimentos, ficha_linhas, produto_ficha, pedido_item_insumos to authenticated;
grant all on ingredientes, ingrediente_movimentos, ficha_linhas, produto_ficha, pedido_item_insumos to service_role;

-- quantas unidades base vale 1 da unidade informada; nulo = incompatível
create function _insumo_fator(p_unidade text, p_base text) returns numeric
language sql immutable as $$
  select case
    when p_base = 'g' and p_unidade = 'g' then 1 when p_base = 'g' and p_unidade = 'kg' then 1000
    when p_base = 'ml' and p_unidade = 'ml' then 1 when p_base = 'ml' and p_unidade = 'L' then 1000
    when p_base = 'un' and p_unidade = 'un' then 1 end::numeric
$$;

-- reservado por checkouts dentro do prazo. VOLATILE de propósito: depois de esperar o FOR UPDATE,
-- precisa de um snapshot novo pra enxergar a reserva de quem passou na frente.
create function _insumo_reservado(p_ingrediente_id uuid, p_exceto_pedido uuid default null) returns numeric
language sql volatile security definer set search_path to 'public' as $$
  select coalesce(sum(r.quantidade), 0)
  from pedido_item_insumos r join pedidos p on p.id = r.pedido_id
  where r.ingrediente_id = p_ingrediente_id and r.expira_em > now()
    and p.status = 'aguardando_pagamento' and p.estoque_pendente_em is null
    and r.pedido_id is distinct from p_exceto_pedido
$$;

-- cria (p_id nulo) ou edita. Contagem, mínimo e custo vêm na unidade p_unidade.
create function ingrediente_salvar(p_loja_id uuid, p_id uuid, p_nome text, p_unidade text, p_contagem numeric, p_minimo numeric, p_custo numeric)
returns uuid
language plpgsql security definer set search_path to 'public' as $$
declare
  v_base text := case when p_unidade in ('g','kg') then 'g' when p_unidade in ('ml','L') then 'ml' when p_unidade = 'un' then 'un' end;
  v_f numeric;
  v_id uuid;
  v_atual text;
  v_saldo numeric(14,3);
begin
  if not coalesce(is_admin_da_loja(p_loja_id), false) then raise exception 'Sem acesso a esta loja.'; end if;
  if v_base is null then raise exception 'Unidade inválida.'; end if;
  if nullif(trim(p_nome), '') is null or length(trim(p_nome)) > 120 then raise exception 'Informe o nome do ingrediente.'; end if;
  if p_minimo < 0 or p_custo < 0 then raise exception 'Mínimo e custo não podem ser negativos.'; end if;
  v_f := _insumo_fator(p_unidade, v_base);
  begin
    if p_id is null then
      if p_contagem is null or p_contagem < 0 then raise exception 'Informe a contagem inicial (pode ser zero).'; end if;
      v_saldo := p_contagem * v_f;
      insert into ingredientes (loja_id, nome, base, saldo, minimo, custo)
      values (p_loja_id, trim(p_nome), v_base, v_saldo, p_minimo * v_f, p_custo / v_f) returning id into v_id;
      insert into ingrediente_movimentos (loja_id, ingrediente_id, tipo, delta, saldo_depois, motivo, usuario_id)
      values (p_loja_id, v_id, 'inicial', v_saldo, v_saldo, 'Contagem inicial', auth.uid());
    else
      select base into v_atual from ingredientes where id = p_id and loja_id = p_loja_id and ativo for update;
      if not found then raise exception 'Ingrediente não encontrado.'; end if;
      if v_atual <> v_base then raise exception 'A unidade escolhida não é compatível com a deste ingrediente.'; end if;
      update ingredientes set nome = trim(p_nome), minimo = p_minimo * v_f, custo = p_custo / v_f where id = p_id;
      v_id := p_id;
    end if;
  exception when unique_violation then
    raise exception 'Já existe um ingrediente com esse nome.';
  end;
  return v_id;
end $$;

create function ingrediente_remover(p_id uuid) returns void
language plpgsql security definer set search_path to 'public' as $$
declare v_loja uuid;
begin
  select loja_id into v_loja from ingredientes where id = p_id and ativo for update;
  if v_loja is null or not coalesce(is_admin_da_loja(v_loja), false) then raise exception 'Ingrediente não encontrado.'; end if;
  if exists (select 1 from ficha_linhas where ingrediente_id = p_id) then
    raise exception 'Este ingrediente está em uma ficha técnica. Tire-o das fichas antes de remover.';
  end if;
  if _insumo_reservado(p_id) > 0 then raise exception 'Há pedidos aguardando pagamento com este ingrediente.'; end if;
  update ingredientes set ativo = false where id = p_id;
end $$;

-- entrada e perda: quanto entrou/saiu (p_embalagens x p_quantidade). ajuste: o total contado, e só grava
-- se o saldo ainda é o que estava na tela (senão apagaria uma venda feita durante a contagem).
create function ingrediente_movimentar(p_id uuid, p_tipo text, p_quantidade numeric, p_unidade text, p_embalagens integer, p_motivo text, p_chave uuid, p_saldo_visto numeric default null)
returns numeric
language plpgsql security definer set search_path to 'public' as $$
declare
  v ingredientes%rowtype;
  v_f numeric;
  v_qtd numeric(14,3);
  v_delta numeric(14,3);
  v_saldo numeric(14,3);
begin
  select * into v from ingredientes where id = p_id and ativo for update;
  if not found or not coalesce(is_admin_da_loja(v.loja_id), false) then raise exception 'Ingrediente não encontrado.'; end if;
  if p_chave is null then raise exception 'Chave da operação ausente.'; end if;
  if exists (select 1 from ingrediente_movimentos where chave = p_chave and loja_id = v.loja_id) then return v.saldo; end if;
  v_f := _insumo_fator(p_unidade, v.base);
  if v_f is null then raise exception 'A unidade escolhida não é compatível com a deste ingrediente.'; end if;
  if p_quantidade is null or p_quantidade < 0 or coalesce(p_embalagens, 1) < 1 then raise exception 'Quantidade inválida.'; end if;
  v_qtd := p_quantidade * v_f * coalesce(p_embalagens, 1);

  if p_tipo = 'entrada' and v_qtd > 0 then
    v_delta := v_qtd;
  elsif p_tipo = 'perda' and v_qtd > 0 then
    if v_qtd > v.saldo then raise exception 'A perda é maior que o saldo atual. Faça uma conferência de saldo.'; end if;
    v_delta := -v_qtd;
  elsif p_tipo = 'ajuste' then
    if p_saldo_visto is distinct from v.saldo then raise exception 'O saldo mudou enquanto você contava. Confira de novo.'; end if;
    v_delta := v_qtd - v.saldo;
  else
    raise exception 'Movimentação inválida.';
  end if;

  update ingredientes set saldo = saldo + v_delta where id = p_id returning saldo into v_saldo;
  insert into ingrediente_movimentos (loja_id, ingrediente_id, tipo, delta, saldo_depois, motivo, usuario_id, chave)
  values (v.loja_id, p_id, p_tipo, v_delta, v_saldo,
          coalesce(nullif(left(trim(p_motivo), 200), ''), case p_tipo when 'entrada' then 'Entrada de mercadoria' when 'perda' then 'Perda' else 'Conferência de saldo' end),
          auth.uid(), p_chave);
  return v_saldo;
end $$;

-- substitui a ficha inteira do produto. p_linhas: [{ingrediente_id, tamanho_id, opcao_id, quantidade, unidade}]
create function ficha_salvar(p_produto_id uuid, p_linhas jsonb) returns void
language plpgsql security definer set search_path to 'public' as $$
declare
  v_loja uuid;
  l jsonb;
  v_base text;
  v_qtd numeric;
  v_tam uuid;
  v_op uuid;
begin
  select loja_id into v_loja from produtos where id = p_produto_id for update;
  if v_loja is null or not coalesce(is_admin_da_loja(v_loja), false) then raise exception 'Produto não encontrado.'; end if;
  if jsonb_typeof(p_linhas) is distinct from 'array' then raise exception 'Ficha inválida.'; end if;
  delete from ficha_linhas where produto_id = p_produto_id;
  for l in select * from jsonb_array_elements(p_linhas) loop
    select base into v_base from ingredientes where id = (l->>'ingrediente_id')::uuid and loja_id = v_loja and ativo;
    if not found then raise exception 'Um ingrediente da ficha não existe nesta loja.'; end if;
    v_qtd := (l->>'quantidade')::numeric * _insumo_fator(l->>'unidade', v_base);
    if v_qtd is null then raise exception 'Uma linha da ficha usa uma unidade incompatível com o ingrediente.'; end if;
    if round(v_qtd, 3) <= 0 then raise exception 'As quantidades da ficha precisam ser maiores que zero.'; end if;
    v_tam := (l->>'tamanho_id')::uuid;
    v_op := (l->>'opcao_id')::uuid;
    if v_tam is not null and not exists (select 1 from produto_tamanhos where id = v_tam and produto_id = p_produto_id) then
      raise exception 'O tamanho escolhido não pertence a este produto.';
    end if;
    if v_op is not null and not exists (select 1 from produto_opcoes o join produto_grupos g on g.id = o.grupo_id where o.id = v_op and g.produto_id = p_produto_id) then
      raise exception 'O adicional escolhido não pertence a este produto.';
    end if;
    begin
      insert into ficha_linhas (loja_id, produto_id, tamanho_id, opcao_id, ingrediente_id, quantidade)
      values (v_loja, p_produto_id, v_tam, v_op, (l->>'ingrediente_id')::uuid, v_qtd);
    exception when unique_violation then
      raise exception 'O mesmo ingrediente aparece duas vezes na mesma parte da ficha.';
    end;
  end loop;
end $$;

-- 'sem' | 'pronto' (saldo de unidades, Fase 2) | 'ficha'. Os dois controles se excluem.
create function produto_controle_definir(p_produto_id uuid, p_modo text, p_contagem integer default null) returns void
language plpgsql security definer set search_path to 'public' as $$
declare
  v_loja uuid;
  v_atual text;
begin
  select loja_id into v_loja from produtos where id = p_produto_id for update;
  if v_loja is null or not coalesce(is_admin_da_loja(v_loja), false) then raise exception 'Produto não encontrado.'; end if;
  if p_modo is null or p_modo not in ('sem', 'pronto', 'ficha') then raise exception 'Modo de controle inválido.'; end if;
  perform 1 from estoque_produtos where produto_id = p_produto_id for update;
  v_atual := case
    when exists (select 1 from produto_ficha where produto_id = p_produto_id and ativa) then 'ficha'
    when exists (select 1 from estoque_produtos where produto_id = p_produto_id and ativo) then 'pronto'
    else 'sem' end;
  if v_atual = p_modo then return; end if;

  -- trocar com checkout em aberto soltaria a reserva de um cliente ou baixaria duas vezes
  if exists (
    select 1 from pedido_itens i join pedidos p on p.id = i.pedido_id
    where i.produto_id = p_produto_id and p.status = 'aguardando_pagamento'
      and (p.estoque_pendente_em is not null
           or exists (select 1 from estoque_reservas r where r.pedido_id = p.id and r.produto_id = p_produto_id and r.expira_em > now())
           or exists (select 1 from pedido_item_insumos s where s.pedido_item_id = i.id and s.expira_em > now()))
  ) then
    raise exception 'Há pedidos aguardando pagamento ou decisão com este produto. Resolva-os ou espere o prazo do pagamento (até 20 min) para trocar o controle.';
  end if;

  if p_modo = 'ficha' then
    if not exists (select 1 from ficha_linhas where produto_id = p_produto_id and opcao_id is null) then
      raise exception 'Salve a ficha com pelo menos um ingrediente antes de ligar o consumo por ela.';
    end if;
    update estoque_produtos set ativo = false where produto_id = p_produto_id;
    insert into produto_ficha (produto_id, loja_id, ativa) values (p_produto_id, v_loja, true)
      on conflict (produto_id) do update set ativa = true;
  else
    update produto_ficha set ativa = false where produto_id = p_produto_id;
    if p_modo = 'pronto' then
      perform estoque_ativar(p_produto_id, p_contagem,
        (select minimo from estoque_produtos where produto_id = p_produto_id),
        (select prazo_dias from estoque_produtos where produto_id = p_produto_id));
    else
      update estoque_produtos set ativo = false where produto_id = p_produto_id;
    end if;
  end if;
end $$;

-- o caminho antigo (aba Estoque) não pode ligar unidades por cima de uma ficha ativa
create function _insumos_exclusividade() returns trigger
language plpgsql security definer set search_path to 'public' as $$
begin
  if new.ativo and exists (select 1 from produto_ficha where produto_id = new.produto_id and ativa) then
    raise exception 'Este produto consome pela ficha técnica. Troque o controle na aba Ficha técnica.';
  end if;
  return new;
end $$;
create trigger estoque_produtos_exclui_ficha before insert or update of ativo on estoque_produtos
  for each row execute function _insumos_exclusividade();

-- pedido pago, baixado e depois cancelado: os ingredientes voltam ou viram perda, pelas quantidades baixadas
create function insumos_resolver_cancelamento(p_pedido_id uuid, p_destino text) returns void
language plpgsql security definer set search_path to 'public' as $$
declare
  v_loja uuid;
  r record;
  v_saldo numeric(14,3);
begin
  select loja_id into v_loja from pedidos where id = p_pedido_id and status = 'cancelado' for update;
  if v_loja is null or not coalesce(is_admin_da_loja(v_loja), false) then raise exception 'Pedido cancelado não encontrado.'; end if;
  if p_destino is null or p_destino not in ('retorno', 'perda') then raise exception 'Destino inválido.'; end if;
  for r in
    select m.ingrediente_id, -m.delta as qtd from ingrediente_movimentos m
    where m.pedido_id = p_pedido_id and m.tipo = 'venda'
      and not exists (select 1 from ingrediente_movimentos x where x.pedido_id = p_pedido_id and x.ingrediente_id = m.ingrediente_id and x.tipo in ('retorno','perda_cancelamento'))
    order by m.ingrediente_id
  loop
    select saldo into v_saldo from ingredientes where id = r.ingrediente_id for update;
    if p_destino = 'retorno' then
      update ingredientes set saldo = saldo + r.qtd where id = r.ingrediente_id returning saldo into v_saldo;
      insert into ingrediente_movimentos (loja_id, ingrediente_id, tipo, delta, saldo_depois, motivo, pedido_id, usuario_id)
      values (v_loja, r.ingrediente_id, 'retorno', r.qtd, v_saldo, 'Pedido cancelado: voltou ao estoque', p_pedido_id, auth.uid());
    else
      insert into ingrediente_movimentos (loja_id, ingrediente_id, tipo, delta, saldo_depois, motivo, pedido_id, usuario_id)
      values (v_loja, r.ingrediente_id, 'perda_cancelamento', 0, v_saldo, 'Pedido cancelado: perda', p_pedido_id, auth.uid());
    end if;
  end loop;
end $$;

-- O que o cardápio do cliente não pode vender agora por falta de ingrediente. Só ids, nenhuma quantidade.
create function insumos_indisponiveis(p_loja_id uuid) returns jsonb
language sql volatile security definer set search_path to 'public' as $$
  with livre as (
    select i.id, i.saldo - _insumo_reservado(i.id) as disp from ingredientes i where i.loja_id = p_loja_id
  ), ativos as (
    select f.produto_id from produto_ficha f where f.loja_id = p_loja_id and f.ativa
  ), tamanhos as (
    select a.produto_id, t.id as tamanho_id,
      exists (
        select 1 from ficha_linhas l join livre v on v.id = l.ingrediente_id
        where l.produto_id = a.produto_id and l.opcao_id is null and l.quantidade > v.disp
          and case when exists (select 1 from ficha_linhas x where x.produto_id = a.produto_id and x.tamanho_id = t.id)
                   then l.tamanho_id = t.id else l.tamanho_id is null end
      ) as falta
    from ativos a left join produto_tamanhos t on t.produto_id = a.produto_id
  ), opcoes as (
    select distinct l.opcao_id from ficha_linhas l join livre v on v.id = l.ingrediente_id
    where l.opcao_id is not null and l.quantidade > v.disp and l.produto_id in (select produto_id from ativos)
  ), produtos_fora as (
    select produto_id from tamanhos group by produto_id having bool_and(falta)
    union
    select g.produto_id from produto_grupos g
    where g.minimo > 0 and g.produto_id in (select produto_id from ativos)
      and exists (select 1 from produto_opcoes o where o.grupo_id = g.id and o.id in (select opcao_id from opcoes))
      and not exists (select 1 from produto_opcoes o where o.grupo_id = g.id and o.disponivel and o.id not in (select opcao_id from opcoes))
  )
  select jsonb_build_object(
    'produtos', coalesce((select jsonb_agg(produto_id) from produtos_fora), '[]'::jsonb),
    'tamanhos', coalesce((select jsonb_agg(tamanho_id) from tamanhos where falta and tamanho_id is not null), '[]'::jsonb),
    'opcoes', coalesce((select jsonb_agg(opcao_id) from opcoes), '[]'::jsonb))
$$;

revoke all on function _insumo_fator(text, text) from public, anon, authenticated;
revoke all on function _insumo_reservado(uuid, uuid) from public, anon, authenticated;
revoke all on function _insumos_exclusividade() from public, anon, authenticated;
revoke all on function ingrediente_salvar(uuid, uuid, text, text, numeric, numeric, numeric) from public, anon;
revoke all on function ingrediente_remover(uuid) from public, anon;
revoke all on function ingrediente_movimentar(uuid, text, numeric, text, integer, text, uuid, numeric) from public, anon;
revoke all on function ficha_salvar(uuid, jsonb) from public, anon;
revoke all on function produto_controle_definir(uuid, text, integer) from public, anon;
revoke all on function insumos_resolver_cancelamento(uuid, text) from public, anon;
grant execute on function ingrediente_salvar(uuid, uuid, text, text, numeric, numeric, numeric) to authenticated, service_role;
grant execute on function ingrediente_remover(uuid) to authenticated, service_role;
grant execute on function ingrediente_movimentar(uuid, text, numeric, text, integer, text, uuid, numeric) to authenticated, service_role;
grant execute on function ficha_salvar(uuid, jsonb) to authenticated, service_role;
grant execute on function produto_controle_definir(uuid, text, integer) to authenticated, service_role;
grant execute on function insumos_resolver_cancelamento(uuid, text) to authenticated, service_role;
revoke all on function insumos_indisponiveis(uuid) from public;
grant execute on function insumos_indisponiveis(uuid) to anon, authenticated, service_role;

-- ajuste pos-aplicacao (advisor): search_path fixo
alter function public._insumo_fator(text, text) set search_path = public;
