-- FONTE ÚNICA DE CATÁLOGO, VÍNCULOS POR TIPO E REGULARIZAÇÃO DE ITEM SEM VÍNCULO. APLICADA em 2026-12-18.
-- Depende de 2026-12-24_multiplas_contas_a/b (já em produção). Compatível com o código publicado antes dela.
-- Ordem: aplicar esta migration -> publicar o código que a usa. Rollback: _rollback_2026-12-25_fonte_catalogo_vinculos.sql
-- (o rollback recusa se já houver regularização gravada, pra não perder auditoria).
set local lock_timeout = '3s';

-- 1) FONTE ÚNICA DE IMPORTAÇÃO --------------------------------------------------------------------------
-- No máximo UMA conexão por loja operacional com fonte_catalogo = true. O banco garante (índice parcial);
-- a troca passa pela função abaixo, que trava a loja e confere a fonte que o operador viu.
alter table public.loja_integracoes add column fonte_catalogo boolean not null default false;
create unique index uq_loja_fonte_catalogo on public.loja_integracoes (loja_id) where fonte_catalogo;

-- Fonte atual = a única conexão iFood com merchant que já tem produtos importados dela (mesma prova do backfill da A).
update public.loja_integracoes i set fonte_catalogo = true
 where i.provedor = 'ifood' and i.merchant_id is not null
   and (select count(*) from public.loja_integracoes c where c.loja_id = i.loja_id and c.provedor = 'ifood' and c.merchant_id is not null) = 1
   and exists (select 1 from public.produtos p where p.loja_id = i.loja_id and p.ifood_item_id is not null);

create table public.fonte_catalogo_historico (
  id bigint generated always as identity primary key,
  loja_id uuid not null references public.lojas(id) on delete cascade,
  de_integracao_id uuid references public.loja_integracoes(id) on delete set null,
  para_integracao_id uuid references public.loja_integracoes(id) on delete set null,
  usuario_id uuid,
  criado_em timestamptz not null default now()
);
alter table public.fonte_catalogo_historico enable row level security;
revoke all on public.fonte_catalogo_historico from public, anon, authenticated;
grant all on public.fonte_catalogo_historico to service_role;
grant usage, select on sequence public.fonte_catalogo_historico_id_seq to service_role;

-- Troca (ou define, ou limpa) a fonte. p_esperada = a fonte que o operador viu na tela (nula = nenhuma).
-- Duas trocas ao mesmo tempo: a segunda vê outra fonte e recebe 'fonte_mudou'.
create function public.integracao_definir_fonte_catalogo(p_loja_id uuid, p_nova uuid, p_esperada uuid, p_usuario uuid default null)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_atual uuid;
begin
  perform 1 from lojas where id = p_loja_id for update;
  if not found then raise exception 'loja_inexistente'; end if;
  select id into v_atual from loja_integracoes where loja_id = p_loja_id and fonte_catalogo;
  if v_atual is distinct from p_esperada then
    raise exception 'fonte_mudou' using detail = coalesce(v_atual::text, '');
  end if;
  if p_nova is not null then
    if not exists (select 1 from loja_integracoes where id = p_nova and loja_id = p_loja_id and provedor = 'ifood' and status = 'conectada') then
      raise exception 'conexao_nao_pode_ser_fonte';
    end if;
  end if;
  if v_atual is not distinct from p_nova then
    return jsonb_build_object('alterada', false, 'fonte', v_atual);
  end if;
  update loja_integracoes set fonte_catalogo = false where loja_id = p_loja_id and fonte_catalogo;
  if p_nova is not null then update loja_integracoes set fonte_catalogo = true where id = p_nova; end if;
  insert into fonte_catalogo_historico (loja_id, de_integracao_id, para_integracao_id, usuario_id) values (p_loja_id, v_atual, p_nova, p_usuario);
  return jsonb_build_object('alterada', true, 'fonte', p_nova, 'anterior', v_atual);
end $$;
revoke all on function public.integracao_definir_fonte_catalogo(uuid, uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public.integracao_definir_fonte_catalogo(uuid, uuid, uuid, uuid) to service_role;

-- 2) VÍNCULOS: item, variação (tamanho) e adicional (opção), com a origem da associação ---------------------
alter table public.produto_vinculos_externos
  add column tipo text not null default 'item' check (tipo in ('item', 'tamanho', 'opcao')),
  add column tamanho_id uuid,
  add column opcao_id uuid,
  -- importado = veio do catálogo da fonte; confirmado = o lojista associou; sugerido = sugestão por nome/código, NÃO vale pra baixa
  add column origem text not null default 'importado' check (origem in ('importado', 'confirmado', 'sugerido')),
  add column confirmado_por uuid,
  add column confirmado_em timestamptz,
  add constraint vinculo_tipo_alvo check (
    (tipo = 'item' and tamanho_id is null and opcao_id is null)
    or (tipo = 'tamanho' and tamanho_id is not null and opcao_id is null)
    or (tipo = 'opcao' and opcao_id is not null and tamanho_id is null));
-- A restrição antiga (integracao_id, item_externo_id) FICA por enquanto: o importador já publicado faz upsert por ela.
-- Removê-la numa migration posterior, depois de publicar o código novo (só é preciso quando houver vínculo de variação).
create unique index uq_vinculo_externo on public.produto_vinculos_externos (integracao_id, tipo, item_externo_id);

-- Só vínculo de item e não "sugerido" resolve produto na baixa (nome igual não garante equivalência).
create or replace function public._item_externo_produto(p_pedido_id uuid, p_loja_id uuid, p_item_externo_id text)
returns uuid
language sql
stable
security definer
set search_path to 'public'
as $$
  select coalesce(
    case when pd.integracao_id is not null then
      (select v.produto_id from produto_vinculos_externos v
        where v.integracao_id = pd.integracao_id and v.tipo = 'item' and v.origem <> 'sugerido' and v.item_externo_id = p_item_externo_id)
    end,
    case when pd.origem = 'ifood'
          and (pd.integracao_id is null
               or (select count(*) from loja_integracoes c where c.loja_id = p_loja_id and c.provedor = 'ifood') = 1)
      then (select p.id from produtos p where p.loja_id = p_loja_id and p.ifood_item_id = p_item_externo_id)
    end
  )
  from pedidos pd
  where pd.id = p_pedido_id and p_item_externo_id is not null
$$;
revoke all on function public._item_externo_produto(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public._item_externo_produto(uuid, uuid, text) to service_role;

-- 3) REGULARIZAÇÃO DE ITEM SEM VÍNCULO (baixa de UM item, uma vez, com auditoria) ---------------------------
-- O livro de estoque é chaveado por (pedido, produto, 'venda'): um segundo item do mesmo pedido que caia no
-- mesmo produto seria engolido. A regularização grava um movimento próprio, chaveado pelo ITEM do pedido.
alter table public.estoque_movimentos add column pedido_item_id uuid references public.pedido_itens(id) on delete cascade;
do $$
declare c text;
begin
  select conname into c from pg_constraint
   where conrelid = 'public.estoque_movimentos'::regclass and contype = 'c' and pg_get_constraintdef(oid) ilike '%venda%';
  if c is not null then execute format('alter table public.estoque_movimentos drop constraint %I', c); end if;
end $$;
alter table public.estoque_movimentos add constraint estoque_movimentos_tipo_check
  check (tipo in ('inicial', 'entrada', 'perda', 'ajuste', 'venda', 'retorno', 'perda_cancelamento', 'regularizacao'));
drop index public.uq_estoque_mov_pedido;
create unique index uq_estoque_mov_pedido on public.estoque_movimentos (pedido_id, produto_id, tipo)
  where pedido_id is not null and tipo <> 'regularizacao';
create unique index uq_estoque_mov_regularizacao on public.estoque_movimentos (pedido_item_id) where tipo = 'regularizacao';

create table public.estoque_regularizacoes (
  id bigint generated always as identity primary key,
  loja_id uuid not null references public.lojas(id) on delete cascade,
  pedido_id uuid not null references public.pedidos(id) on delete cascade,
  pedido_item_id uuid not null unique references public.pedido_itens(id) on delete cascade,
  produto_id uuid not null references public.produtos(id),
  integracao_id uuid references public.loja_integracoes(id) on delete set null,
  quantidade integer not null,
  saldo_antes integer,
  saldo_depois integer,
  usuario_id uuid,
  criado_em timestamptz not null default now()
);
create index idx_estoque_regularizacoes_loja on public.estoque_regularizacoes (loja_id, criado_em desc);
alter table public.estoque_regularizacoes enable row level security;
create policy "estoque_regularizacoes: admin da loja le" on public.estoque_regularizacoes for select using (public.is_admin_da_loja(loja_id));
revoke all on public.estoque_regularizacoes from public, anon, authenticated;
grant select on public.estoque_regularizacoes to authenticated;
grant all on public.estoque_regularizacoes to service_role;
grant usage, select on sequence public.estoque_regularizacoes_id_seq to service_role;

-- p_confirmar = false só mostra o impacto no saldo. true grava (idempotente por item). Produto com ficha técnica
-- ainda não é regularizado aqui (a composição do pedido não existe pra esse item): devolve erro claro.
create function public.estoque_regularizar_item(p_loja_id uuid, p_pedido_item_id uuid, p_produto_id uuid, p_usuario uuid default null, p_confirmar boolean default false)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_item record;
  v_saldo integer;
  v_produto text;
begin
  select i.id, i.pedido_id, i.quantidade, i.nome_produto_no_momento, p.loja_id, p.origem, p.status, p.integracao_id
    into v_item
    from pedido_itens i join pedidos p on p.id = i.pedido_id where i.id = p_pedido_item_id;
  if not found or v_item.loja_id <> p_loja_id then raise exception 'item_inexistente'; end if;
  if v_item.origem not in ('ifood', '99food') then raise exception 'pedido_nao_externo'; end if;
  if v_item.status in ('cancelado', 'aguardando_pagamento') then raise exception 'pedido_nao_regularizavel'; end if;

  select nome into v_produto from produtos where id = p_produto_id and loja_id = p_loja_id;
  if not found then raise exception 'produto_de_outra_loja'; end if;
  if exists (select 1 from produto_ficha where produto_id = p_produto_id and ativa) then raise exception 'ficha_nao_suportada'; end if;

  if exists (select 1 from estoque_regularizacoes where pedido_item_id = p_pedido_item_id) then
    return jsonb_build_object('ja_regularizado', true);
  end if;
  if not exists (select 1 from estoque_sem_vinculo where pedido_item_id = p_pedido_item_id and resolvido_em is null) then
    raise exception 'sem_pendencia';
  end if;

  select saldo into v_saldo from estoque_produtos where produto_id = p_produto_id and loja_id = p_loja_id and ativo for update;
  if not p_confirmar then
    return jsonb_build_object('produto', v_produto, 'quantidade', v_item.quantidade,
      'controla_estoque', found, 'saldo_antes', v_saldo, 'saldo_depois', case when found then v_saldo - v_item.quantidade end);
  end if;

  if found then
    update estoque_produtos set saldo = saldo - v_item.quantidade where produto_id = p_produto_id returning saldo into v_saldo;
    insert into estoque_movimentos (loja_id, produto_id, tipo, delta, saldo_depois, motivo, pedido_id, pedido_item_id, usuario_id)
    values (p_loja_id, p_produto_id, 'regularizacao', -v_item.quantidade, v_saldo, 'Regularização de item sem vínculo', v_item.pedido_id, p_pedido_item_id, p_usuario);
    insert into estoque_regularizacoes (loja_id, pedido_id, pedido_item_id, produto_id, integracao_id, quantidade, saldo_antes, saldo_depois, usuario_id)
    values (p_loja_id, v_item.pedido_id, p_pedido_item_id, p_produto_id, v_item.integracao_id, v_item.quantidade, v_saldo + v_item.quantidade, v_saldo, p_usuario);
  else
    insert into estoque_regularizacoes (loja_id, pedido_id, pedido_item_id, produto_id, integracao_id, quantidade, usuario_id)
    values (p_loja_id, v_item.pedido_id, p_pedido_item_id, p_produto_id, v_item.integracao_id, v_item.quantidade, p_usuario);
  end if;
  update estoque_sem_vinculo set resolvido_em = now() where pedido_item_id = p_pedido_item_id;
  return jsonb_build_object('regularizado', true, 'saldo_depois', v_saldo);
end $$;
revoke all on function public.estoque_regularizar_item(uuid, uuid, uuid, uuid, boolean) from public, anon, authenticated;
grant execute on function public.estoque_regularizar_item(uuid, uuid, uuid, uuid, boolean) to service_role;
