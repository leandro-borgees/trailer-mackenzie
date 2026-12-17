-- Fase 8, parte B: liga os ingredientes ao checkout, à confirmação do pagamento, à baixa e aos pedidos externos.
-- Depende da parte A. Os ajustes em funções de produção são inserções pontuais sobre a definição viva:
-- se alguma âncora não estiver exatamente uma vez, a migration para e nada é aplicado.
-- Sem begin/commit: aplicada por apply_migration, que já roda numa transação.

set local lock_timeout = '5s';

alter table pedido_itens add column if not exists tamanho_id uuid;

create function _insumos_reservar_item() returns trigger
language plpgsql security definer set search_path to 'public' as $$
declare
  v_loja uuid;
  r record;
  v_saldo numeric(14,3);
begin
  if new.produto_id is null then return null; end if;
  select p.loja_id into v_loja from pedidos p
    where p.id = new.pedido_id and p.status = 'aguardando_pagamento' and p.origem = 'proprio';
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
create trigger pedido_itens_reservar_insumos after insert on pedido_itens
  for each row execute function _insumos_reservar_item();

-- trava os ingredientes do pedido e responde se falta algum. Só olha a composição copiada no pedido.
create function _insumos_falta(p_pedido_id uuid, p_loja_id uuid) returns boolean
language plpgsql security definer set search_path to 'public' as $$
declare
  r record;
  v_saldo numeric(14,3);
  v_falta boolean := false;
begin
  for r in
    select ingrediente_id, sum(quantidade) as qtd, bool_and(expira_em > now()) as valida
    from pedido_item_insumos where pedido_id = p_pedido_id and loja_id = p_loja_id
    group by ingrediente_id order by ingrediente_id
  loop
    select saldo into v_saldo from ingredientes where id = r.ingrediente_id for update;
    if exists (select 1 from ingrediente_movimentos where pedido_id = p_pedido_id and ingrediente_id = r.ingrediente_id and tipo = 'venda') then
      continue;
    end if;
    -- reserva própria válida: basta o saldo; vencida, não pode levar o que outro reservou
    if not r.valida then v_saldo := v_saldo - _insumo_reservado(r.ingrediente_id, p_pedido_id); end if;
    if v_saldo < r.qtd then v_falta := true; end if;
  end loop;
  return v_falta;
end $$;

-- baixa pela composição copiada. Idempotente por (pedido, ingrediente, 'venda').
create function _insumos_baixar(p_pedido_id uuid, p_loja_id uuid) returns void
language plpgsql security definer set search_path to 'public' as $$
declare
  r record;
  v_saldo numeric(14,3);
begin
  for r in
    select ingrediente_id, sum(quantidade) as qtd from pedido_item_insumos
    where pedido_id = p_pedido_id and loja_id = p_loja_id
    group by ingrediente_id order by ingrediente_id
  loop
    perform 1 from ingredientes where id = r.ingrediente_id for update;
    if exists (select 1 from ingrediente_movimentos where pedido_id = p_pedido_id and ingrediente_id = r.ingrediente_id and tipo = 'venda') then
      continue;
    end if;
    update ingredientes set saldo = saldo - r.qtd where id = r.ingrediente_id returning saldo into v_saldo;
    insert into ingrediente_movimentos (loja_id, ingrediente_id, tipo, delta, saldo_depois, motivo, pedido_id)
    values (p_loja_id, r.ingrediente_id, 'venda', -r.qtd, v_saldo, 'Venda confirmada', p_pedido_id);
  end loop;
end $$;

-- pago sem estoque: a reserva de ingredientes deixa de valer, como a de unidades
create function _insumos_ao_ficar_pendente() returns trigger
language plpgsql security definer set search_path to 'public' as $$
begin
  update pedido_item_insumos set expira_em = now() where pedido_id = new.id and expira_em > now();
  return null;
end $$;
create trigger pedidos_insumos_pendente after update of estoque_pendente_em on pedidos
  for each row when (old.estoque_pendente_em is null and new.estoque_pendente_em is not null)
  execute function _insumos_ao_ficar_pendente();

-- cobrança recusada: solta as duas reservas (a cópia da composição fica, pra um pagamento tardio)
create or replace function public.estoque_liberar_reserva(p_pedido_id uuid)
returns void language sql security definer set search_path to 'public' as $$
  delete from estoque_reservas r
  using pedidos p
  where r.pedido_id = p_pedido_id and p.id = r.pedido_id and p.status = 'aguardando_pagamento';
  update pedido_item_insumos s set expira_em = now()
  from pedidos p
  where s.pedido_id = p_pedido_id and p.id = s.pedido_id and p.status = 'aguardando_pagamento' and s.expira_em > now();
$$;

-- marketplace: só a ficha base, e só por ifood_item_id. Tamanho ou adicional com ficha vira pendência.
create function _insumos_baixar_externo(p_pedido_id uuid, p_loja_id uuid) returns void
language plpgsql security definer set search_path to 'public' as $$
begin
  insert into pedido_item_insumos (pedido_item_id, ingrediente_id, pedido_id, loja_id, quantidade, custo_unitario, expira_em)
  select i.id, l.ingrediente_id, p_pedido_id, p_loja_id, l.quantidade * i.quantidade, g.custo, now()
  from pedido_itens i
  join produtos p on p.loja_id = p_loja_id and p.ifood_item_id = i.origem_item_id
  join produto_ficha f on f.produto_id = p.id and f.ativa
  join ficha_linhas l on l.produto_id = p.id and l.opcao_id is null and l.tamanho_id is null
  join ingredientes g on g.id = l.ingrediente_id
  where i.pedido_id = p_pedido_id
    and not exists (select 1 from ficha_linhas t where t.produto_id = p.id and t.tamanho_id is not null)
  on conflict do nothing;

  insert into estoque_sem_vinculo (loja_id, pedido_id, pedido_item_id, nome, quantidade)
  select p_loja_id, p_pedido_id, i.id, i.nome_produto_no_momento || ' (conferir ingredientes de tamanho ou adicional)', i.quantidade
  from pedido_itens i
  join produtos p on p.loja_id = p_loja_id and p.ifood_item_id = i.origem_item_id
  join produto_ficha f on f.produto_id = p.id and f.ativa
  where i.pedido_id = p_pedido_id
    and (exists (select 1 from ficha_linhas t where t.produto_id = p.id and t.tamanho_id is not null)
         or (i.opcoes is not null and exists (select 1 from ficha_linhas t where t.produto_id = p.id and t.opcao_id is not null)))
  on conflict (pedido_item_id) do nothing;

  perform _insumos_baixar(p_pedido_id, p_loja_id);
end $$;

do $patch$
declare
  p record;
  v_def text;
begin
  for p in
    select * from (values
      ('public._criar_pedido_core(uuid,uuid,jsonb,text,text,jsonb,numeric,numeric)',
       $a$  for v_item in select * from jsonb_array_elements(p_itens) loop$a$,
       $b$  perform 1 from ingredientes g
    where g.id in (
      select l.ingrediente_id from ficha_linhas l join produto_ficha f on f.produto_id = l.produto_id and f.ativa
      where l.loja_id = p_loja_id and l.produto_id in (
        select (x->>'produto_id')::uuid from jsonb_array_elements(p_itens) x where (x->>'produto_id') ~ v_uuid_regex
      )
    )
    order by g.id
    for update;

  for v_item in select * from jsonb_array_elements(p_itens) loop$b$),
      ('public._criar_pedido_core(uuid,uuid,jsonb,text,text,jsonb,numeric,numeric)',
       $a$jsonb_build_object('nome', v_opcao.nome,$a$,
       $b$jsonb_build_object('opcao_id', v_opcao.id, 'nome', v_opcao.nome,$b$),
      ('public._criar_pedido_core(uuid,uuid,jsonb,text,text,jsonb,numeric,numeric)',
       $a$produto_id, nome_produto_no_momento, tamanho_nome, quantidade,$a$,
       $b$produto_id, tamanho_id, nome_produto_no_momento, tamanho_nome, quantidade,$b$),
      ('public._criar_pedido_core(uuid,uuid,jsonb,text,text,jsonb,numeric,numeric)',
       $a$v_pedido_id, v_produto.id, v_produto.nome, v_tamanho_nome,$a$,
       $b$v_pedido_id, v_produto.id, case when (v_item->>'tamanho_id') is not null then v_tamanho.id end, v_produto.nome, v_tamanho_nome,$b$),
      ('public._estoque_falta(uuid,uuid)',
       $a$  return v_falta;$a$,
       $b$  return _insumos_falta(p_pedido_id, p_loja_id) or v_falta;$b$),
      ('public._estoque_ao_mudar_status()',
       $a$  delete from estoque_reservas where pedido_id = new.id;$a$,
       $b$  if new.status <> 'cancelado' and new.origem = 'proprio' then
    perform _insumos_baixar(new.id, new.loja_id);
  end if;
  delete from estoque_reservas where pedido_id = new.id;$b$),
      ('public._estoque_baixar_externo(uuid,uuid)',
       $a$if exists (select 1 from estoque_produtos where loja_id = p_loja_id and ativo) then$a$,
       $b$perform _insumos_baixar_externo(p_pedido_id, p_loja_id);
  if exists (select 1 from estoque_produtos where loja_id = p_loja_id and ativo) or exists (select 1 from produto_ficha where loja_id = p_loja_id and ativa) then$b$),
      ('public._estoque_99food_ao_aceitar()',
       $a$    if exists (select 1 from estoque_produtos where loja_id = new.loja_id and ativo) then$a$,
       $b$    insert into estoque_sem_vinculo (loja_id, pedido_id, pedido_item_id, nome, quantidade)
      select new.loja_id, new.id, i.id, i.nome_produto_no_momento || ' (conferir ingredientes)', i.quantidade from pedido_itens i
      join produto_ficha f on f.produto_id = i.produto_id and f.ativa
      where i.pedido_id = new.id on conflict (pedido_item_id) do nothing;
    if exists (select 1 from estoque_produtos where loja_id = new.loja_id and ativo) or exists (select 1 from produto_ficha where loja_id = new.loja_id and ativa) then$b$)
    ) t(funcao, de, para)
  loop
    v_def := replace(pg_get_functiondef(p.funcao::regprocedure), chr(13), '');
    if (length(v_def) - length(replace(v_def, replace(p.de, chr(13), ''), ''))) <> length(replace(p.de, chr(13), '')) then
      raise exception 'ingredientes: % não tem o formato esperado (âncora: %)', p.funcao, left(p.de, 80);
    end if;
    execute replace(v_def, replace(p.de, chr(13), ''), replace(p.para, chr(13), ''));
  end loop;
end $patch$;

revoke all on function _insumos_reservar_item() from public, anon, authenticated;
revoke all on function _insumos_falta(uuid, uuid) from public, anon, authenticated;
revoke all on function _insumos_baixar(uuid, uuid) from public, anon, authenticated;
revoke all on function _insumos_ao_ficar_pendente() from public, anon, authenticated;
revoke all on function _insumos_baixar_externo(uuid, uuid) from public, anon, authenticated;
