-- APLICADA em produção em 2026-12-17 (Fase 2: estoque, taxa com conciliação, estorno manual). Não aplicar de novo.
--
-- Controle de estoque opcional por produto (um saldo por produto, todos os tamanhos).
-- As colunas antigas produtos.gerenciar_estoque / estoque_quantidade ficam sem uso (nenhum produto usava).
--
-- Como entra em cada fluxo:
--   * checkout do site: _criar_pedido_core trava de uma vez, em ordem de produto_id, os saldos de todos os itens
--     do carrinho (sem deadlock entre carrinhos em ordem inversa). O trigger no INSERT de pedido_itens reserva
--     por 20 min (o Pix vale 15). Sem unidade livre, o erro desfaz o pedido inteiro, antes de existir cobrança.
--   * pagamento confirmado: confirmar_pagamento_pedido trava os saldos e confere. Com unidade: em preparo + baixa,
--     na mesma transação. Sem unidade (reserva venceu e outro levou): o pedido FICA em aguardando_pagamento, com
--     pagamento_referencia gravada e estoque_pendente_em preenchido, até o lojista liberar ou cancelar.
--     Venda do site nunca deixa o saldo negativo.
--   * iFood: ifood_registrar_pedido grava o id do item e baixa só no ramo de pedido novo (reenvio não baixa).
--     Vínculo só por id igual a produtos.ifood_item_id, na mesma loja. Nunca por nome. Item sem vínculo vira
--     linha em estoque_sem_vinculo. O pedido do iFood já chega confirmado: se passar do saldo, o saldo fica
--     negativo e a tela mostra divergência.
--   * cancelamento de pedido pago: nada automático; o lojista escolhe retorno ou perda.

begin;
-- se alguma tabela estiver ocupada, desiste em vez de segurar o checkout e o polling do iFood na fila
set local lock_timeout = '5s';

create table estoque_produtos (
  produto_id uuid primary key references produtos(id) on delete cascade,
  loja_id uuid not null references lojas(id) on delete cascade,
  ativo boolean not null default true,
  -- pode ficar negativo de propósito: venda já confirmada acima do saldo
  saldo integer not null,
  minimo integer check (minimo >= 0),
  prazo_dias integer check (prazo_dias between 0 and 365),
  ativado_em timestamptz not null default now()
);
create index idx_estoque_produtos_loja on estoque_produtos (loja_id);

create table estoque_movimentos (
  id bigint generated always as identity primary key,
  loja_id uuid not null references lojas(id) on delete cascade,
  produto_id uuid not null references produtos(id) on delete cascade,
  tipo text not null check (tipo in ('inicial','entrada','perda','ajuste','venda','retorno','perda_cancelamento')),
  delta integer not null,
  saldo_depois integer not null,
  motivo text not null,
  pedido_id uuid references pedidos(id) on delete cascade,
  usuario_id uuid,
  -- chave de idempotência das ações do painel (duplo toque, reenvio)
  chave uuid,
  criado_em timestamptz not null default now()
);
create index idx_estoque_movimentos_loja on estoque_movimentos (loja_id, criado_em desc);
create unique index uq_estoque_mov_pedido on estoque_movimentos (pedido_id, produto_id, tipo) where pedido_id is not null;
create unique index uq_estoque_mov_resolucao on estoque_movimentos (pedido_id, produto_id) where tipo in ('retorno','perda_cancelamento');
create unique index uq_estoque_mov_chave on estoque_movimentos (chave) where chave is not null;

create table estoque_reservas (
  pedido_id uuid not null references pedidos(id) on delete cascade,
  produto_id uuid not null references produtos(id) on delete cascade,
  loja_id uuid not null references lojas(id) on delete cascade,
  quantidade integer not null check (quantidade > 0),
  expira_em timestamptz not null,
  primary key (pedido_id, produto_id)
);
create index idx_estoque_reservas_produto on estoque_reservas (produto_id);
create index idx_estoque_reservas_loja on estoque_reservas (loja_id);

-- item de pedido externo que não corresponde a nenhum produto da loja: fica pendente até o lojista conferir
create table estoque_sem_vinculo (
  id bigint generated always as identity primary key,
  loja_id uuid not null references lojas(id) on delete cascade,
  pedido_id uuid not null references pedidos(id) on delete cascade,
  pedido_item_id uuid not null unique references pedido_itens(id) on delete cascade,
  nome text not null,
  quantidade integer not null,
  criado_em timestamptz not null default now(),
  resolvido_em timestamptz
);
create index idx_estoque_sem_vinculo_loja on estoque_sem_vinculo (loja_id) where resolvido_em is null;

alter table pedido_itens add column if not exists origem_item_id text;
-- preenchido quando o pagamento foi aprovado mas não havia unidade: espera decisão do lojista
alter table pedidos add column if not exists estoque_pendente_em timestamptz;

alter table estoque_produtos enable row level security;
alter table estoque_movimentos enable row level security;
alter table estoque_reservas enable row level security;
alter table estoque_sem_vinculo enable row level security;
create policy "estoque_sem_vinculo: admin da loja le" on estoque_sem_vinculo for select using (is_admin_da_loja(loja_id));
revoke all on estoque_sem_vinculo from anon, authenticated;
grant select on estoque_sem_vinculo to authenticated;
grant all on estoque_sem_vinculo to service_role;

-- só leitura pro admin da loja; toda escrita passa pelas funções abaixo
create policy "estoque_produtos: admin da loja le" on estoque_produtos for select using (is_admin_da_loja(loja_id));
create policy "estoque_movimentos: admin da loja le" on estoque_movimentos for select using (is_admin_da_loja(loja_id));
create policy "estoque_reservas: admin da loja le" on estoque_reservas for select using (is_admin_da_loja(loja_id));

revoke all on estoque_produtos, estoque_movimentos, estoque_reservas from anon, authenticated;
grant select on estoque_produtos, estoque_movimentos, estoque_reservas to authenticated;
grant all on estoque_produtos, estoque_movimentos, estoque_reservas to service_role;

-- Unidades presas por checkouts ainda dentro do prazo (opcionalmente sem contar um pedido). VOLATILE de
-- propósito: depois de esperar o FOR UPDATE, a consulta precisa de um snapshot novo pra enxergar a reserva
-- de quem passou na frente.
create function _estoque_reservado(p_produto_id uuid, p_exceto_pedido uuid default null)
returns integer
language sql
volatile
security definer
set search_path to 'public'
as $$
  select coalesce(sum(r.quantidade), 0)::int
  from estoque_reservas r join pedidos p on p.id = r.pedido_id
  where r.produto_id = p_produto_id and r.expira_em > now() and p.status = 'aguardando_pagamento'
    and r.pedido_id is distinct from p_exceto_pedido;
$$;

create function _estoque_reservar_item()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_saldo integer;
  v_livre integer;
  v_loja uuid;
begin
  if new.produto_id is null then
    return null;
  end if;
  select loja_id into v_loja from pedidos where id = new.pedido_id and status = 'aguardando_pagamento';
  if v_loja is null then
    return null;
  end if;

  select saldo into v_saldo from estoque_produtos
    where produto_id = new.produto_id and loja_id = v_loja and ativo
    for update;
  if not found then
    return null; -- produto sem controle de estoque: venda normal
  end if;

  v_livre := v_saldo - _estoque_reservado(new.produto_id);
  if v_livre < new.quantidade then
    if v_livre <= 0 then
      raise exception '"%" esgotou. Remova o item e tente novamente.', new.nome_produto_no_momento;
    end if;
    raise exception 'Não há unidades suficientes de "%". Diminua a quantidade e tente novamente.', new.nome_produto_no_momento;
  end if;

  insert into estoque_reservas (pedido_id, produto_id, loja_id, quantidade, expira_em)
  values (new.pedido_id, new.produto_id, v_loja, new.quantidade, now() + interval '20 minutes')
  on conflict (pedido_id, produto_id)
  do update set quantidade = estoque_reservas.quantidade + excluded.quantidade, expira_em = excluded.expira_em;
  return null;
end;
$$;

create trigger pedido_itens_reservar_estoque
  after insert on pedido_itens
  for each row execute function _estoque_reservar_item();

-- Baixa de UM produto de UM pedido. Idempotente por (pedido, produto, 'venda').
create function _estoque_baixar(p_pedido_id uuid, p_loja_id uuid, p_produto_id uuid, p_quantidade integer)
returns void
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_saldo integer;
begin
  select saldo into v_saldo from estoque_produtos
    where produto_id = p_produto_id and loja_id = p_loja_id and ativo
    for update;
  if not found then
    return;
  end if;
  if exists (select 1 from estoque_movimentos where pedido_id = p_pedido_id and produto_id = p_produto_id and tipo = 'venda') then
    return;
  end if;
  update estoque_produtos set saldo = saldo - p_quantidade where produto_id = p_produto_id returning saldo into v_saldo;
  insert into estoque_movimentos (loja_id, produto_id, tipo, delta, saldo_depois, motivo, pedido_id)
  values (p_loja_id, p_produto_id, 'venda', -p_quantidade, v_saldo, 'Venda confirmada', p_pedido_id);
end;
$$;

-- Trava os saldos dos produtos do pedido (em ordem) e responde se falta unidade pra algum deles.
-- Com a reserva do próprio pedido ainda válida, basta o saldo; vencida, não pode levar o que outro reservou.
create function _estoque_falta(p_pedido_id uuid, p_loja_id uuid)
returns boolean
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  r record;
  v_saldo integer;
  v_propria integer;
  v_falta boolean := false;
begin
  for r in
    select produto_id, sum(quantidade)::int as qtd from pedido_itens
    where pedido_id = p_pedido_id and produto_id is not null
    group by produto_id order by produto_id
  loop
    select saldo into v_saldo from estoque_produtos
      where produto_id = r.produto_id and loja_id = p_loja_id and ativo
      for update;
    if not found then
      continue;
    end if;
    if exists (select 1 from estoque_movimentos where pedido_id = p_pedido_id and produto_id = r.produto_id and tipo = 'venda') then
      continue;
    end if;
    select quantidade into v_propria from estoque_reservas
      where pedido_id = p_pedido_id and produto_id = r.produto_id and expira_em > now();
    if coalesce(v_propria, 0) < r.qtd then
      v_saldo := v_saldo - _estoque_reservado(r.produto_id, p_pedido_id);
    end if;
    if v_saldo < r.qtd then
      v_falta := true;
    end if;
  end loop;
  return v_falta;
end;
$$;

-- Qualquer saída de aguardando_pagamento, por qualquer caminho. Sem exception handler de propósito:
-- o status e a baixa valem juntos ou não valem.
create function _estoque_ao_mudar_status()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  r record;
begin
  if new.status <> 'cancelado' and new.origem = 'proprio' then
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
  delete from estoque_reservas where pedido_id = new.id;
  return null;
end;
$$;

create trigger pedidos_estoque_status
  after update of status on pedidos
  for each row
  when (old.status = 'aguardando_pagamento' and new.status <> 'aguardando_pagamento')
  execute function _estoque_ao_mudar_status();

-- Mesma função de produção, com a conferência de estoque antes de mandar pro preparo.
create or replace function public.confirmar_pagamento_pedido(p_id uuid, p_referencia text)
returns void
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_loja uuid;
  v_pendente timestamptz;
begin
  -- trava o pedido: dois callbacks simultâneos do mesmo pagamento passam um de cada vez
  select loja_id, estoque_pendente_em into v_loja, v_pendente
    from pedidos where id = p_id and status = 'aguardando_pagamento'
    for update;
  if not found or v_pendente is not null then
    return; -- já confirmado, cancelado ou já marcado como pendente: reenvio não muda nada
  end if;

  if _estoque_falta(p_id, v_loja) then
    update pedidos
      set pagamento_referencia = p_referencia, estoque_pendente_em = now(), atualizado_em = now()
      where id = p_id;
    delete from estoque_reservas where pedido_id = p_id;
    return;
  end if;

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
$function$;

-- O lojista repôs o produto e quer atender o pedido que ficou pendente.
create function estoque_liberar_pedido_pago(p_pedido_id uuid)
returns void
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_loja uuid;
begin
  select loja_id into v_loja from pedidos
    where id = p_pedido_id and status = 'aguardando_pagamento' and estoque_pendente_em is not null
    for update;
  if v_loja is null or not is_admin_da_loja(v_loja) then
    raise exception 'Pedido pendente não encontrado.';
  end if;
  if _estoque_falta(p_pedido_id, v_loja) then
    raise exception 'Ainda não há unidades suficientes. Registre a entrada antes de liberar.';
  end if;
  update pedidos p
  set status = 'em_preparo',
      estoque_pendente_em = null,
      pronto_estimado_em = now() + make_interval(
        mins => coalesce((select tempo_preparo_minutos from loja_config where loja_id = p.loja_id), 20)
              + case when p.tipo_entrega = 'entrega'
                     then coalesce((select entrega_acrescimo_min from loja_config where loja_id = p.loja_id), 0) else 0 end
      ),
      atualizado_em = now()
  where p.id = p_pedido_id;
end;
$$;

create function estoque_resolver_sem_vinculo(p_id bigint)
returns void
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_loja uuid;
begin
  select loja_id into v_loja from estoque_sem_vinculo where id = p_id;
  if v_loja is null or not is_admin_da_loja(v_loja) then
    raise exception 'Pendência não encontrada.';
  end if;
  update estoque_sem_vinculo set resolvido_em = now() where id = p_id and resolvido_em is null;
end;
$$;

create function _estoque_baixar_externo(p_pedido_id uuid, p_loja_id uuid)
returns void
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  r record;
begin
  for r in
    select p.id as produto_id, sum(i.quantidade)::int as qtd
    from pedido_itens i
    join produtos p on p.loja_id = p_loja_id and p.ifood_item_id = i.origem_item_id
    where i.pedido_id = p_pedido_id and i.origem_item_id is not null
    group by p.id order by p.id
  loop
    perform _estoque_baixar(p_pedido_id, p_loja_id, r.produto_id, r.qtd);
  end loop;

  -- só pra loja que controla estoque de alguma coisa
  if exists (select 1 from estoque_produtos where loja_id = p_loja_id and ativo) then
    insert into estoque_sem_vinculo (loja_id, pedido_id, pedido_item_id, nome, quantidade)
    select p_loja_id, p_pedido_id, i.id, i.nome_produto_no_momento, i.quantidade
    from pedido_itens i
    where i.pedido_id = p_pedido_id
      and not exists (select 1 from produtos p where p.loja_id = p_loja_id and p.ifood_item_id = i.origem_item_id)
    on conflict (pedido_item_id) do nothing;
  end if;
end;
$$;

-- Checkout: trava os saldos do carrinho inteiro, em ordem, antes de inserir o primeiro item. Uma inserção na
-- função de produção, sem copiar o resto dela; se a função tiver mudado, a migration para aqui e nada é aplicado.
do $patch$
declare
  v_def text := pg_get_functiondef('public._criar_pedido_core(uuid,uuid,jsonb,text,text,jsonb,numeric,numeric)'::regprocedure);
  v_ancora text := '  for v_item in select * from jsonb_array_elements(p_itens) loop';
  v_trava text := $t$  perform 1 from estoque_produtos e
    where e.loja_id = p_loja_id and e.ativo
      and e.produto_id in (
        select (x->>'produto_id')::uuid from jsonb_array_elements(p_itens) x where (x->>'produto_id') ~ v_uuid_regex
      )
    order by e.produto_id
    for update;

$t$;
begin
  if (length(v_def) - length(replace(v_def, v_ancora, ''))) <> length(v_ancora) then
    raise exception 'estoque: _criar_pedido_core não tem o formato esperado; revisar antes de aplicar';
  end if;
  execute replace(v_def, v_ancora, v_trava || v_ancora);
end;
$patch$;

-- Mesma função de produção (backup: _backup_ifood_registrar_pedido_antes_estoque.sql) com duas mudanças:
-- grava origem_item_id e chama a baixa, isolada num bloco que nunca derruba o registro do pedido.
create or replace function public.ifood_registrar_pedido(
  p_loja_id uuid, p_origem_pedido_id text, p_codigo text, p_valor_total numeric, p_nome text, p_celular text,
  p_dados jsonb, p_itens jsonb, p_criado_em timestamptz default now(), p_status text default 'em_preparo'
)
returns uuid
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_id uuid;
  v_tempo int;
  v_item jsonb;
begin
  if p_status not in ('em_preparo', 'finalizado', 'retirado', 'cancelado') then
    raise exception 'Status inválido: %', p_status;
  end if;

  select tempo_preparo_minutos into v_tempo from loja_config where loja_id = p_loja_id;

  insert into pedidos (
    loja_id, cliente_id, status, valor_total, pagamento_gateway, origem,
    origem_pedido_id, origem_codigo, cliente_nome_externo, cliente_celular_externo,
    origem_dados, pronto_estimado_em, criado_em
  ) values (
    p_loja_id, null, p_status, p_valor_total, 'ifood', 'ifood',
    p_origem_pedido_id, p_codigo, p_nome, p_celular,
    p_dados,
    case when p_status = 'em_preparo' then now() + make_interval(mins => coalesce(v_tempo, 20)) end,
    coalesce(p_criado_em, now())
  )
  on conflict (loja_id, origem, origem_pedido_id) where origem_pedido_id is not null do nothing
  returning id into v_id;

  if v_id is null then
    select id into v_id from pedidos
      where loja_id = p_loja_id and origem = 'ifood' and origem_pedido_id = p_origem_pedido_id;
    return v_id;
  end if;

  for v_item in select * from jsonb_array_elements(coalesce(p_itens, '[]'::jsonb)) loop
    insert into pedido_itens (pedido_id, produto_id, nome_produto_no_momento, quantidade, preco_no_momento, observacoes, opcoes, origem_item_id)
    values (
      v_id, null, v_item->>'nome', greatest((v_item->>'quantidade')::int, 1),
      coalesce((v_item->>'preco_unitario')::numeric, 0), nullif(v_item->>'observacoes', ''),
      case when jsonb_typeof(v_item->'opcoes') = 'array' and jsonb_array_length(v_item->'opcoes') > 0 then v_item->'opcoes' end,
      nullif(v_item->>'item_id', '')
    );
  end loop;

  if p_status <> 'cancelado' then
    begin
      perform _estoque_baixar_externo(v_id, p_loja_id);
    exception when others then
      raise warning 'estoque: falha na baixa do pedido iFood %: %', v_id, sqlerrm;
    end;
  end if;

  return v_id;
end;
$function$;

-- Liga o controle com uma contagem inicial (ou religa, com contagem nova).
create function estoque_ativar(p_produto_id uuid, p_contagem integer, p_minimo integer default null, p_prazo_dias integer default null)
returns void
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_loja uuid;
  v_antes integer;
  v_ativo boolean;
begin
  select loja_id into v_loja from produtos where id = p_produto_id;
  if v_loja is null or not is_admin_da_loja(v_loja) then
    raise exception 'Produto não encontrado.';
  end if;
  if p_contagem is null or p_contagem < 0 then
    raise exception 'Informe a contagem inicial em unidades.';
  end if;

  select saldo, ativo into v_antes, v_ativo from estoque_produtos where produto_id = p_produto_id for update;
  if not found then
    insert into estoque_produtos (produto_id, loja_id, saldo, minimo, prazo_dias)
    values (p_produto_id, v_loja, p_contagem, p_minimo, p_prazo_dias);
    insert into estoque_movimentos (loja_id, produto_id, tipo, delta, saldo_depois, motivo, usuario_id)
    values (v_loja, p_produto_id, 'inicial', p_contagem, p_contagem, 'Contagem inicial', auth.uid());
  elsif v_ativo then
    return; -- já ligado: duplo toque não recomeça o saldo
  else
    update estoque_produtos
      set ativo = true, saldo = p_contagem, minimo = p_minimo, prazo_dias = p_prazo_dias, ativado_em = now()
      where produto_id = p_produto_id;
    insert into estoque_movimentos (loja_id, produto_id, tipo, delta, saldo_depois, motivo, usuario_id)
    values (v_loja, p_produto_id, 'inicial', p_contagem - v_antes, p_contagem, 'Contagem ao religar o controle', auth.uid());
  end if;
end;
$$;

create function estoque_configurar(p_produto_id uuid, p_ativo boolean, p_minimo integer, p_prazo_dias integer)
returns void
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_loja uuid;
begin
  select loja_id into v_loja from estoque_produtos where produto_id = p_produto_id for update;
  if v_loja is null or not is_admin_da_loja(v_loja) then
    raise exception 'Produto não encontrado.';
  end if;
  update estoque_produtos set ativo = p_ativo, minimo = p_minimo, prazo_dias = p_prazo_dias where produto_id = p_produto_id;
  if not p_ativo then
    delete from estoque_reservas where produto_id = p_produto_id;
  end if;
end;
$$;

-- entrada e perda: p_quantidade é quanto entrou/saiu. ajuste: p_quantidade é o total contado.
create function estoque_movimentar(p_produto_id uuid, p_tipo text, p_quantidade integer, p_motivo text, p_chave uuid)
returns integer
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_loja uuid;
  v_saldo integer;
  v_delta integer;
begin
  select loja_id, saldo into v_loja, v_saldo from estoque_produtos where produto_id = p_produto_id and ativo for update;
  if v_loja is null or not is_admin_da_loja(v_loja) then
    raise exception 'Produto não encontrado ou sem controle de estoque.';
  end if;
  if p_chave is null then
    raise exception 'Chave da operação ausente.';
  end if;
  if exists (select 1 from estoque_movimentos where chave = p_chave and loja_id = v_loja) then
    return v_saldo;
  end if;

  if p_tipo = 'entrada' and p_quantidade > 0 then
    v_delta := p_quantidade;
  elsif p_tipo = 'perda' and p_quantidade > 0 then
    if p_quantidade > v_saldo then
      raise exception 'A perda é maior que o saldo atual. Faça um ajuste por contagem.';
    end if;
    v_delta := -p_quantidade;
  elsif p_tipo = 'ajuste' and p_quantidade >= 0 then
    v_delta := p_quantidade - v_saldo;
  else
    raise exception 'Movimentação inválida.';
  end if;

  update estoque_produtos set saldo = saldo + v_delta where produto_id = p_produto_id returning saldo into v_saldo;
  insert into estoque_movimentos (loja_id, produto_id, tipo, delta, saldo_depois, motivo, usuario_id, chave)
  values (v_loja, p_produto_id, p_tipo, v_delta, v_saldo,
          coalesce(nullif(left(trim(p_motivo), 200), ''),
                   case p_tipo when 'entrada' then 'Entrada de mercadoria' when 'perda' then 'Perda' else 'Ajuste por contagem' end),
          auth.uid(), p_chave);
  return v_saldo;
end;
$$;

-- Pedido pago e depois cancelado: o lojista diz se a unidade voltou ou se perdeu. Só vale a primeira resposta.
create function estoque_resolver_cancelamento(p_pedido_id uuid, p_produto_id uuid, p_destino text)
returns void
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_loja uuid;
  v_saldo integer;
  v_qtd integer;
begin
  select loja_id into v_loja from pedidos where id = p_pedido_id and status = 'cancelado';
  if v_loja is null or not is_admin_da_loja(v_loja) then
    raise exception 'Pedido cancelado não encontrado.';
  end if;
  if p_destino is null or p_destino not in ('retorno', 'perda') then
    raise exception 'Destino inválido.';
  end if;

  select saldo into v_saldo from estoque_produtos where produto_id = p_produto_id and loja_id = v_loja for update;
  if not found then
    raise exception 'Produto sem controle de estoque.';
  end if;
  select -delta into v_qtd from estoque_movimentos where pedido_id = p_pedido_id and produto_id = p_produto_id and tipo = 'venda';
  if v_qtd is null then
    raise exception 'Este pedido não baixou estoque desse produto.';
  end if;
  if exists (select 1 from estoque_movimentos where pedido_id = p_pedido_id and produto_id = p_produto_id and tipo in ('retorno', 'perda_cancelamento')) then
    return;
  end if;

  if p_destino = 'retorno' then
    update estoque_produtos set saldo = saldo + v_qtd where produto_id = p_produto_id returning saldo into v_saldo;
    insert into estoque_movimentos (loja_id, produto_id, tipo, delta, saldo_depois, motivo, pedido_id, usuario_id)
    values (v_loja, p_produto_id, 'retorno', v_qtd, v_saldo, 'Pedido cancelado: voltou ao estoque', p_pedido_id, auth.uid());
  else
    insert into estoque_movimentos (loja_id, produto_id, tipo, delta, saldo_depois, motivo, pedido_id, usuario_id)
    values (v_loja, p_produto_id, 'perda_cancelamento', 0, v_saldo, format('Pedido cancelado: perda de %s un.', v_qtd), p_pedido_id, auth.uid());
  end if;
end;
$$;

-- Cobrança recusada ou que falhou ao ser criada: solta a reserva na hora. Só o servidor chama.
create function estoque_liberar_reserva(p_pedido_id uuid)
returns void
language sql
security definer
set search_path to 'public'
as $$
  delete from estoque_reservas r
  using pedidos p
  where r.pedido_id = p_pedido_id and p.id = r.pedido_id and p.status = 'aguardando_pagamento';
$$;

-- Função nova no Supabase nasce com execute pra anon e authenticated: revogar explicitamente.
revoke all on function _estoque_reservado(uuid, uuid) from public, anon, authenticated;
revoke all on function _estoque_falta(uuid, uuid) from public, anon, authenticated;
revoke all on function _estoque_reservar_item() from public, anon, authenticated;
revoke all on function _estoque_baixar(uuid, uuid, uuid, integer) from public, anon, authenticated;
revoke all on function _estoque_ao_mudar_status() from public, anon, authenticated;
revoke all on function _estoque_baixar_externo(uuid, uuid) from public, anon, authenticated;
revoke all on function estoque_liberar_reserva(uuid) from public, anon, authenticated;
grant execute on function estoque_liberar_reserva(uuid) to service_role;
revoke all on function estoque_ativar(uuid, integer, integer, integer) from public, anon;
revoke all on function estoque_configurar(uuid, boolean, integer, integer) from public, anon;
revoke all on function estoque_movimentar(uuid, text, integer, text, uuid) from public, anon;
revoke all on function estoque_resolver_cancelamento(uuid, uuid, text) from public, anon;
grant execute on function estoque_ativar(uuid, integer, integer, integer) to authenticated;
grant execute on function estoque_configurar(uuid, boolean, integer, integer) to authenticated;
grant execute on function estoque_movimentar(uuid, text, integer, text, uuid) to authenticated;
grant execute on function estoque_resolver_cancelamento(uuid, uuid, text) to authenticated;

revoke all on function estoque_liberar_pedido_pago(uuid) from public, anon;
revoke all on function estoque_resolver_sem_vinculo(bigint) from public, anon;
grant execute on function estoque_liberar_pedido_pago(uuid) to authenticated;
grant execute on function estoque_resolver_sem_vinculo(bigint) to authenticated;


-- ===== taxa do gateway com conciliação posterior =====
-- A taxa pode chegar antes de existir a transação (pedido pago esperando estoque) ou depois dela
-- (o Mercado Pago ainda não informou o líquido). Fica guardada por pedido e é aplicada por atribuição, nunca somada.
alter table transacoes add column if not exists taxa_pendente boolean not null default false;
alter table transacoes add column if not exists estorno_status text check (estorno_status in ('pendente', 'feito'));
alter table pedidos add column if not exists estorno_pendente_em timestamptz;
alter table pedidos add column if not exists estorno_feito_em timestamptz;

create table if not exists gateway_taxas (
  pedido_id uuid primary key references pedidos(id) on delete cascade,
  taxa numeric(10,2) not null check (taxa >= 0),
  criado_em timestamptz not null default now()
);
alter table gateway_taxas enable row level security;
revoke all on gateway_taxas from anon, authenticated;

create or replace function registrar_taxa_gateway(p_pedido_id uuid, p_taxa numeric)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform 1 from pedidos where id = p_pedido_id for update;
  if not found then raise exception 'Pedido não encontrado.'; end if;
  insert into gateway_taxas (pedido_id, taxa) values (p_pedido_id, p_taxa) on conflict (pedido_id) do nothing;
  update transacoes t set taxa_gateway = g.taxa, taxa_pendente = false, atualizado_em = now()
    from gateway_taxas g where g.pedido_id = p_pedido_id and t.pedido_id = p_pedido_id;
end $$;

create or replace function _transacoes_antes_de_inserir()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_taxa numeric;
begin
  select taxa into v_taxa from gateway_taxas where pedido_id = new.pedido_id;
  if found then
    new.taxa_gateway := v_taxa;
    new.taxa_pendente := false;
  elsif new.gateway = 'mercado_pago' and new.status <> 'cancelado' then
    new.taxa_pendente := true;
  end if;
  select case when estorno_feito_em is not null then 'feito' when estorno_pendente_em is not null then 'pendente' end
    into new.estorno_status from pedidos where id = new.pedido_id;
  return new;
end $$;
drop trigger if exists transacoes_taxa_e_estorno on transacoes;
create trigger transacoes_taxa_e_estorno before insert on transacoes
  for each row execute function _transacoes_antes_de_inserir();

-- ===== devolução: pedido pago e cancelado por falta de estoque fica com estorno pendente até o lojista confirmar =====
create or replace function _estoque_marcar_estorno()
returns trigger language plpgsql set search_path = public as $$
begin
  if new.status = 'cancelado' and old.status = 'aguardando_pagamento' and old.estoque_pendente_em is not null then
    new.estorno_pendente_em := now();
  end if;
  return new;
end $$;
drop trigger if exists pedidos_estoque_estorno on pedidos;
create trigger pedidos_estoque_estorno before update of status on pedidos
  for each row execute function _estoque_marcar_estorno();

create or replace function estoque_confirmar_estorno(p_pedido_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v_loja uuid;
begin
  select loja_id into v_loja from pedidos where id = p_pedido_id and estorno_pendente_em is not null for update;
  if not found or not coalesce(is_admin_da_loja(v_loja), false) then
    raise exception 'Pedido não encontrado ou sem estorno pendente.';
  end if;
  update pedidos set estorno_feito_em = coalesce(estorno_feito_em, now()) where id = p_pedido_id;
  update transacoes set estorno_status = 'feito', atualizado_em = now() where pedido_id = p_pedido_id;
end $$;

revoke all on function registrar_taxa_gateway(uuid, numeric) from public, anon, authenticated;
grant execute on function registrar_taxa_gateway(uuid, numeric) to service_role;
revoke all on function _transacoes_antes_de_inserir() from public, anon, authenticated;
revoke all on function _estoque_marcar_estorno() from public, anon, authenticated;
revoke all on function estoque_confirmar_estorno(uuid) from public, anon;
grant execute on function estoque_confirmar_estorno(uuid) to authenticated;


commit;
