-- desfaz 2027-01-02_caixa_fiado.sql. Só antes de haver venda de balcão (os check falham se houver).
drop trigger if exists pedidos_balcao_cancelado on pedidos;
drop function if exists balcao_vender(uuid,uuid,jsonb,jsonb,numeric,text,uuid,boolean,numeric), balcao_cancelar(uuid,text), _balcao_ao_cancelar(),
  fiado_receber(uuid,uuid,numeric,text), caixa_fechar(uuid,numeric,text), caixa_movimentar(uuid,text,numeric,text), caixa_abrir(uuid,numeric), _caixa_aberto(uuid), _caixa_dinheiro(uuid);
drop table if exists fiado_lancamentos, caixa_movimentos, caixa_sessoes;
alter table pedidos drop column if exists balcao_chave;
alter table pedidos drop constraint pedidos_origem_check;
alter table pedidos add constraint pedidos_origem_check check (origem in ('proprio','ifood','99food','keeta'));
alter table pedidos drop constraint pedidos_pagamento_metodo_check;
alter table pedidos add constraint pedidos_pagamento_metodo_check check (pagamento_metodo in ('pix','debito','credito'));

create or replace function _estoque_ao_mudar_status() returns trigger language plpgsql security definer set search_path to 'public' as $$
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
  if new.status <> 'cancelado' and new.origem = 'proprio' then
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
      and p.origem <> 'proprio'
      and p.status not in ('aguardando_pagamento', 'cancelado')
      and is_admin_da_loja(p_loja_id)
  ) t
  group by t.origem, t.chave;
$$;
