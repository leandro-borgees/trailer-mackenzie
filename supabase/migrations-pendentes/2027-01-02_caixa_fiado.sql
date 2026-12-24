-- Caixa: venda no balcão, abertura/fechamento e fiado. Venda de balcão é origem 'balcao' (sem cliente do site):
-- não entra em transacoes; o dinheiro é controlado por caixa_movimentos. _criar_pedido_core não muda.
alter table pedidos drop constraint if exists pedidos_origem_check;
alter table pedidos add constraint pedidos_origem_check check (origem in ('proprio','ifood','99food','keeta','balcao'));
alter table pedidos drop constraint if exists pedidos_pagamento_metodo_check;
alter table pedidos add constraint pedidos_pagamento_metodo_check check (pagamento_metodo in ('pix','debito','credito','dinheiro','fiado','misto'));
alter table pedidos add column balcao_chave uuid unique;

create table caixa_sessoes (
  id uuid primary key default gen_random_uuid(),
  loja_id uuid not null references lojas(id) on delete cascade,
  aberto_em timestamptz not null default now(),
  aberto_por uuid,
  valor_inicial numeric(10,2) not null check (valor_inicial >= 0),
  fechado_em timestamptz,
  fechado_por uuid,
  valor_esperado numeric(10,2),
  valor_contado numeric(10,2),
  observacao text
);
create unique index caixa_aberto_unico on caixa_sessoes (loja_id) where fechado_em is null;
create table caixa_movimentos (
  id uuid primary key default gen_random_uuid(),
  loja_id uuid not null references lojas(id) on delete cascade,
  sessao_id uuid not null references caixa_sessoes(id) on delete cascade,
  tipo text not null check (tipo in ('venda','sangria','suprimento','recebimento_fiado','estorno')),
  forma text not null check (forma in ('dinheiro','pix','debito','credito')),
  valor numeric(10,2) not null, -- com sinal: saída é negativa
  pedido_id uuid references pedidos(id) on delete set null,
  cliente_id uuid,
  motivo text,
  criado_em timestamptz not null default now(),
  criado_por uuid
);
create index caixa_movimentos_sessao on caixa_movimentos (sessao_id);
create index caixa_movimentos_pedido on caixa_movimentos (pedido_id);
create table fiado_lancamentos (
  id uuid primary key default gen_random_uuid(),
  loja_id uuid not null references lojas(id) on delete cascade,
  cliente_id uuid not null references clientes_manuais(id) on delete restrict,
  pedido_id uuid references pedidos(id) on delete set null,
  valor numeric(10,2) not null, -- positivo: deve; negativo: pagou ou estornou
  criado_em timestamptz not null default now()
);
create index fiado_cliente on fiado_lancamentos (loja_id, cliente_id);

alter table caixa_sessoes enable row level security;
alter table caixa_movimentos enable row level security;
alter table fiado_lancamentos enable row level security;
create policy caixa_sessoes_le on caixa_sessoes for select to authenticated using (is_admin_da_loja(loja_id));
create policy caixa_movimentos_le on caixa_movimentos for select to authenticated using (is_admin_da_loja(loja_id));
create policy fiado_le on fiado_lancamentos for select to authenticated using (is_admin_da_loja(loja_id));
revoke all on caixa_sessoes, caixa_movimentos, fiado_lancamentos from anon, authenticated;
grant select on caixa_sessoes, caixa_movimentos, fiado_lancamentos to authenticated;
grant all on caixa_sessoes, caixa_movimentos, fiado_lancamentos to service_role;

-- sessão aberta, travada até o fim da transação (venda e fechamento passam um de cada vez)
create function _caixa_aberto(p_loja_id uuid) returns uuid language plpgsql security definer set search_path = public as $$
declare v uuid;
begin
  if not coalesce(is_admin_da_loja(p_loja_id), false) then raise exception 'Acesso negado.'; end if;
  select id into v from caixa_sessoes where loja_id = p_loja_id and fechado_em is null for update;
  if v is null then raise exception 'Abra o caixa primeiro.'; end if;
  return v;
end $$;

create function caixa_abrir(p_loja_id uuid, p_valor numeric) returns uuid language plpgsql security definer set search_path = public as $$
declare v uuid;
begin
  if not coalesce(is_admin_da_loja(p_loja_id), false) then raise exception 'Acesso negado.'; end if;
  if p_valor is null or p_valor < 0 then raise exception 'Valor inicial inválido.'; end if;
  insert into caixa_sessoes (loja_id, valor_inicial, aberto_por) values (p_loja_id, round(p_valor, 2), auth.uid()) returning id into v;
  return v;
exception when unique_violation then
  raise exception 'O caixa já está aberto.';
end $$;

create function _caixa_dinheiro(p_sessao uuid) returns numeric language sql stable security definer set search_path = public as $$
  select s.valor_inicial + coalesce((select sum(valor) from caixa_movimentos where sessao_id = s.id and forma = 'dinheiro'), 0)
  from caixa_sessoes s where s.id = p_sessao
$$;

create function caixa_movimentar(p_loja_id uuid, p_tipo text, p_valor numeric, p_motivo text) returns void language plpgsql security definer set search_path = public as $$
declare s uuid := _caixa_aberto(p_loja_id); v numeric(10,2) := round(p_valor, 2);
begin
  if p_tipo not in ('sangria','suprimento') or v is null or v <= 0 then raise exception 'Lançamento inválido.'; end if;
  if coalesce(trim(p_motivo), '') = '' then raise exception 'Informe o motivo.'; end if;
  if p_tipo = 'sangria' and v > _caixa_dinheiro(s) then raise exception 'Não há esse valor em dinheiro no caixa.'; end if;
  insert into caixa_movimentos (loja_id, sessao_id, tipo, forma, valor, motivo, criado_por)
  values (p_loja_id, s, p_tipo, 'dinheiro', case when p_tipo = 'sangria' then -v else v end, left(trim(p_motivo), 200), auth.uid());
end $$;

create function caixa_fechar(p_loja_id uuid, p_contado numeric, p_observacao text default null) returns numeric language plpgsql security definer set search_path = public as $$
declare s uuid := _caixa_aberto(p_loja_id); v numeric(10,2);
begin
  if p_contado is null or p_contado < 0 then raise exception 'Informe o valor contado.'; end if;
  v := _caixa_dinheiro(s);
  update caixa_sessoes set fechado_em = now(), fechado_por = auth.uid(), valor_esperado = v, valor_contado = round(p_contado, 2),
    observacao = nullif(left(trim(coalesce(p_observacao, '')), 300), '') where id = s;
  return v;
end $$;

create function balcao_vender(p_loja_id uuid, p_chave uuid, p_itens jsonb, p_pagamentos jsonb, p_total numeric,
  p_nome text default null, p_cliente_fiado uuid default null, p_entregue boolean default false, p_recebido numeric default null)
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
begin
  if p_chave is null then raise exception 'Venda sem identificação. Recarregue a tela.'; end if;
  -- clique repetido: devolve a venda já feita
  select id, valor_total, origem_dados into v_antiga from pedidos where balcao_chave = p_chave and loja_id = p_loja_id;
  if found then
    return jsonb_build_object('id', v_antiga.id, 'total', v_antiga.valor_total, 'troco', coalesce((v_antiga.origem_dados->>'troco')::numeric, 0), 'repetida', true);
  end if;
  if jsonb_typeof(p_itens) <> 'array' or jsonb_array_length(p_itens) = 0 then raise exception 'Adicione ao menos um item.'; end if;

  insert into pedidos (cliente_id, status, valor_total, pagamento_gateway, loja_id, tipo_entrega, origem, cliente_nome_externo, balcao_chave)
  values (null, 'aguardando_pagamento', 0, 'balcao', p_loja_id, 'retirada', 'balcao', coalesce(nullif(left(trim(coalesce(p_nome, '')), 80), ''), 'Balcão'), p_chave)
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
  if v_fiado > 0 and not exists (select 1 from clientes_manuais where id = p_cliente_fiado and loja_id = p_loja_id) then
    raise exception 'Escolha o cliente do fiado.';
  end if;
  if v_dinheiro > 0 and p_recebido is not null then
    if round(p_recebido, 2) < v_dinheiro then raise exception 'O valor recebido é menor que o cobrado em dinheiro.'; end if;
    v_troco := round(p_recebido, 2) - v_dinheiro;
  end if;

  select tempo_preparo_minutos into v_prep from loja_config where loja_id = p_loja_id;
  update pedidos set valor_total = v_total, pagamento_metodo = v_metodo,
    origem_dados = jsonb_build_object('troco', v_troco, 'pagamentos', p_pagamentos) where id = v_pedido_id;
  -- o gatilho de status baixa o estoque
  update pedidos set status = case when p_entregue then 'retirado' else 'em_preparo' end,
    pronto_estimado_em = case when p_entregue then null else now() + make_interval(mins => coalesce(v_prep, 20)) end,
    atualizado_em = now() where id = v_pedido_id;

  insert into caixa_movimentos (loja_id, sessao_id, tipo, forma, valor, pedido_id, criado_por)
  select p_loja_id, s, 'venda', x->>'forma', round((x->>'valor')::numeric, 2), v_pedido_id, auth.uid()
  from jsonb_array_elements(p_pagamentos) x where x->>'forma' <> 'fiado';
  if v_fiado > 0 then
    insert into fiado_lancamentos (loja_id, cliente_id, pedido_id, valor) values (p_loja_id, p_cliente_fiado, v_pedido_id, v_fiado);
  end if;
  return jsonb_build_object('id', v_pedido_id, 'total', v_total, 'troco', v_troco);
end $$;

-- cancelar venda de balcão (por qualquer caminho) devolve o dinheiro no caixa de HOJE e tira o fiado
create function _balcao_ao_cancelar() returns trigger language plpgsql security definer set search_path = public as $$
declare s uuid;
begin
  if exists (select 1 from caixa_movimentos where pedido_id = new.id and tipo = 'venda') then
    select id into s from caixa_sessoes where loja_id = new.loja_id and fechado_em is null for update;
    if s is null then raise exception 'Abra o caixa para cancelar esta venda.'; end if;
    insert into caixa_movimentos (loja_id, sessao_id, tipo, forma, valor, pedido_id, motivo, criado_por)
    select loja_id, s, 'estorno', forma, -valor, pedido_id, 'Venda cancelada', auth.uid()
    from caixa_movimentos where pedido_id = new.id and tipo = 'venda';
  end if;
  insert into fiado_lancamentos (loja_id, cliente_id, pedido_id, valor)
  select loja_id, cliente_id, pedido_id, -valor from fiado_lancamentos where pedido_id = new.id and valor > 0;
  return null;
end $$;
create trigger pedidos_balcao_cancelado after update of status on pedidos for each row
  when (new.origem = 'balcao' and new.status = 'cancelado' and old.status is distinct from 'cancelado')
  execute function _balcao_ao_cancelar();

create function balcao_cancelar(p_pedido_id uuid, p_destino text default 'retorno') returns void language plpgsql security definer set search_path = public as $$
declare v_loja uuid; v_status text; r record;
begin
  if p_destino not in ('retorno', 'perda') then raise exception 'Destino inválido.'; end if;
  select loja_id, status into v_loja, v_status from pedidos where id = p_pedido_id and origem = 'balcao' for update;
  if v_loja is null or not coalesce(is_admin_da_loja(v_loja), false) then raise exception 'Venda não encontrada.'; end if;
  if v_status = 'cancelado' then return; end if;
  update pedidos set status = 'cancelado', atualizado_em = now() where id = p_pedido_id;
  -- já resolve o estoque: o que saiu volta, ou fica como perda
  for r in select distinct produto_id from estoque_movimentos where pedido_id = p_pedido_id and tipo = 'venda' loop
    perform estoque_resolver_cancelamento(p_pedido_id, r.produto_id, p_destino);
  end loop;
  perform insumos_resolver_cancelamento(p_pedido_id, p_destino);
end $$;

create function fiado_receber(p_loja_id uuid, p_cliente_id uuid, p_valor numeric, p_forma text) returns numeric language plpgsql security definer set search_path = public as $$
declare s uuid := _caixa_aberto(p_loja_id); v numeric(10,2) := round(p_valor, 2); v_deve numeric(10,2);
begin
  if v is null or v <= 0 or p_forma not in ('dinheiro','pix','debito','credito') then raise exception 'Recebimento inválido.'; end if;
  perform 1 from clientes_manuais where id = p_cliente_id and loja_id = p_loja_id for update;
  if not found then raise exception 'Cliente não encontrado.'; end if;
  select coalesce(sum(valor), 0) into v_deve from fiado_lancamentos where loja_id = p_loja_id and cliente_id = p_cliente_id;
  if v > v_deve then raise exception 'O valor passa do que o cliente deve.'; end if;
  insert into fiado_lancamentos (loja_id, cliente_id, valor) values (p_loja_id, p_cliente_id, -v);
  insert into caixa_movimentos (loja_id, sessao_id, tipo, forma, valor, cliente_id, criado_por)
  values (p_loja_id, s, 'recebimento_fiado', p_forma, v, p_cliente_id, auth.uid());
  return v_deve - v;
end $$;

revoke all on function _caixa_aberto(uuid), _caixa_dinheiro(uuid), _balcao_ao_cancelar() from public, anon, authenticated;
revoke all on function caixa_abrir(uuid,numeric), caixa_movimentar(uuid,text,numeric,text), caixa_fechar(uuid,numeric,text),
  balcao_vender(uuid,uuid,jsonb,jsonb,numeric,text,uuid,boolean,numeric), balcao_cancelar(uuid,text), fiado_receber(uuid,uuid,numeric,text) from public, anon, authenticated;
grant execute on function caixa_abrir(uuid,numeric), caixa_movimentar(uuid,text,numeric,text), caixa_fechar(uuid,numeric,text),
  balcao_vender(uuid,uuid,jsonb,jsonb,numeric,text,uuid,boolean,numeric), balcao_cancelar(uuid,text), fiado_receber(uuid,uuid,numeric,text) to authenticated;

-- balcão também baixa estoque e ingredientes
create or replace function _estoque_ao_mudar_status() returns trigger language plpgsql security definer set search_path to 'public' as $$
declare
  r record;
begin
  if new.status <> 'cancelado' and new.origem in ('proprio', 'balcao') then
    if old.estoque_pendente_em is not null and new.estoque_pendente_em is not null then
      raise exception 'Este pedido foi pago sem estoque disponível. Libere ou cancele em Gestão > Estoque.';
    end if;
    if _estoque_falta(new.id, new.loja_id) then
      raise exception 'Não há estoque suficiente para este pedido.';
    end if;
    for r in
      select produto_id, sum(quantidade)::int as qtd from pedido_itens
      where pedido_id = new.id and produto_id is not null
      group by produto_id order by produto_id
    loop
      perform _estoque_baixar(new.id, new.loja_id, r.produto_id, r.qtd);
    end loop;
  end if;
  if new.status <> 'cancelado' and new.origem in ('proprio', 'balcao') then
    perform _insumos_baixar(new.id, new.loja_id);
  end if;
  delete from estoque_reservas where pedido_id = new.id;
  return null;
end $$;

create or replace function _insumos_reservar_item() returns trigger
language plpgsql security definer set search_path to 'public' as $$
declare
  v_loja uuid;
  r record;
  v_saldo numeric(14,3);
begin
  if new.produto_id is null then return null; end if;
  select p.loja_id into v_loja from pedidos p
    where p.id = new.pedido_id and p.status = 'aguardando_pagamento' and p.origem in ('proprio', 'balcao');
  if v_loja is null then return null; end if;
  if not exists (select 1 from produto_ficha where produto_id = new.produto_id and loja_id = v_loja and ativa) then
    return null; -- sem controle ou saldo de produto pronto: não consome ingrediente
  end if;

  insert into pedido_item_insumos (pedido_item_id, ingrediente_id, pedido_id, loja_id, quantidade, custo_unitario, expira_em)
  select new.id, x.ingrediente_id, new.pedido_id, v_loja, sum(x.qtd), i.custo, now() + interval '20 minutes'
  from (
    select l.ingrediente_id, l.quantidade * new.quantidade as qtd
    from ficha_linhas l
    where l.produto_id = new.produto_id and l.opcao_id is null
      and case when exists (select 1 from ficha_linhas t where t.produto_id = new.produto_id and t.tamanho_id = new.tamanho_id)
               then l.tamanho_id = new.tamanho_id else l.tamanho_id is null end
    union all
    select l.ingrediente_id, l.quantidade * coalesce((o->>'quantidade')::int, 1) * new.quantidade
    from jsonb_array_elements(coalesce(new.opcoes, '[]'::jsonb)) o
    join ficha_linhas l on l.produto_id = new.produto_id and l.opcao_id = (o->>'opcao_id')::uuid
  ) x
  join ingredientes i on i.id = x.ingrediente_id and i.loja_id = v_loja
  group by x.ingrediente_id, i.custo;

  -- o reservado já inclui esta linha e os itens anteriores do mesmo carrinho
  for r in select ingrediente_id from pedido_item_insumos where pedido_item_id = new.id order by ingrediente_id loop
    select saldo into v_saldo from ingredientes where id = r.ingrediente_id for update;
    if v_saldo - _insumo_reservado(r.ingrediente_id) < 0 then
      raise exception 'Não há unidades suficientes de "%". Diminua a quantidade ou tire um adicional e tente novamente.', new.nome_produto_no_momento;
    end if;
  end loop;
  return null;
end $$;

create or replace function clientes_externos(p_loja_id uuid)
returns table (
  origem text,
  chave text,
  nome text,
  celular text,
  pedidos bigint,
  total_gasto numeric,
  primeiro_pedido_em timestamptz,
  ultimo_pedido_em timestamptz
)
language sql
stable
security invoker
set search_path to 'public'
as $$
  select
    t.origem,
    t.chave,
    (array_agg(t.nome order by t.criado_em desc))[1],
    (array_agg(t.celular order by t.criado_em desc))[1],
    count(*),
    sum(t.valor_total),
    min(t.criado_em),
    max(t.criado_em)
  from (
    select
      p.origem,
      coalesce(nullif(p.origem_dados->>'cliente_externo_id', ''), 'nome:' || lower(trim(coalesce(p.cliente_nome_externo, '')))) as chave,
      p.cliente_nome_externo as nome,
      p.cliente_celular_externo as celular,
      p.valor_total,
      p.criado_em
    from pedidos p
    where p.loja_id = p_loja_id
      and p.origem not in ('proprio', 'balcao')
      and p.status not in ('aguardando_pagamento', 'cancelado')
      and is_admin_da_loja(p_loja_id)
  ) t
  group by t.origem, t.chave;
$$;
