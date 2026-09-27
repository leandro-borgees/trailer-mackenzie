-- PROMOCOES: desconto percentual por produto ou por categoria, com vigência.
-- O preço com desconto é aplicado no servidor (criar_pedido) — o cardápio só
-- mostra o mesmo cálculo. Havendo mais de uma promoção vigente pro mesmo
-- item, vale a de maior percentual (não acumulam).
create table promocoes (
  id uuid primary key default gen_random_uuid(),
  loja_id uuid not null references lojas(id),
  nome text not null check (length(trim(nome)) > 0),
  percentual numeric(5,2) not null check (percentual > 0 and percentual <= 90),
  escopo text not null check (escopo in ('produto', 'categoria')),
  produto_id uuid references produtos(id),
  categoria text,
  inicio timestamptz,
  fim timestamptz,
  ativa boolean not null default true,
  criado_em timestamptz not null default now(),
  check (
    (escopo = 'produto' and produto_id is not null and categoria is null)
    or (escopo = 'categoria' and categoria is not null and produto_id is null)
  ),
  check (inicio is null or fim is null or fim > inicio)
);

create index idx_promocoes_loja_id on promocoes (loja_id);

alter table promocoes enable row level security;

create policy "promocoes: admin da loja gerencia" on promocoes
  for all using (is_admin_da_loja(loja_id)) with check (is_admin_da_loja(loja_id));

-- O cardápio (cliente) precisa enxergar as promoções vigentes.
create policy "promocoes: vigentes sao publicas" on promocoes
  for select using (
    ativa
    and (inicio is null or inicio <= now())
    and (fim is null or fim > now())
  );

-- Maior percentual vigente pra um produto (0 se não houver promoção).
create or replace function percentual_promocao(p_loja_id uuid, p_produto_id uuid, p_categoria text)
returns numeric
language sql
stable
security definer
set search_path to 'public'
as $$
  select coalesce(max(percentual), 0)
  from promocoes
  where loja_id = p_loja_id
    and ativa
    and (inicio is null or inicio <= now())
    and (fim is null or fim > now())
    and (
      (escopo = 'produto' and produto_id = p_produto_id)
      or (escopo = 'categoria' and categoria is not distinct from p_categoria)
    );
$$;

grant execute on function percentual_promocao(uuid, uuid, text) to authenticated, anon;

-- criar_pedido: igual à versão anterior, só aplica a promoção vigente no
-- preço unitário (produto de tamanho único ou tamanho escolhido).
create or replace function criar_pedido(p_loja_id uuid, p_itens jsonb, p_gateway text default 'pagbank', p_metodo text default null)
returns uuid
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_pedido_id uuid;
  v_total numeric(10,2) := 0;
  v_item jsonb;
  v_produto produtos%rowtype;
  v_tamanho produto_tamanhos%rowtype;
  v_preco numeric(10,2);
  v_tamanho_nome text;
  v_uuid_regex text := '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$';
begin
  if auth.uid() is null then
    raise exception 'É necessário estar logado para fazer um pedido';
  end if;

  if p_gateway not in ('pagbank', 'mercado_pago') then
    raise exception 'Gateway de pagamento inválido: %', p_gateway;
  end if;

  if p_metodo is not null and p_metodo not in ('pix', 'debito', 'credito') then
    raise exception 'Método de pagamento inválido: %', p_metodo;
  end if;

  if not exists (select 1 from lojas where id = p_loja_id and ativa = true) then
    raise exception 'Loja inválida ou inativa.';
  end if;

  insert into pedidos (cliente_id, status, valor_total, pagamento_gateway, pagamento_metodo, loja_id)
  values (auth.uid(), 'aguardando_pagamento', 0, p_gateway, p_metodo, p_loja_id)
  returning id into v_pedido_id;

  for v_item in select * from jsonb_array_elements(p_itens) loop
    if (v_item->>'produto_id') !~ v_uuid_regex then
      raise exception 'Um item do carrinho não existe mais. Remova-o e tente novamente.';
    end if;

    -- a checagem "loja_id = p_loja_id" aqui é a defesa real contra um
    -- loja_id forjado vindo do client: um produto de outra loja simplesmente
    -- não é encontrado, cai no "não existe mais" abaixo.
    select * into v_produto from produtos
      where id = (v_item->>'produto_id')::uuid and ativo = true and disponivel_hoje = true and loja_id = p_loja_id;

    if v_produto.id is null then
      raise exception 'Um item do carrinho não existe mais. Remova-o e tente novamente.';
    end if;

    v_tamanho_nome := null;
    if (v_item->>'tamanho_id') is not null then
      if (v_item->>'tamanho_id') !~ v_uuid_regex then
        raise exception 'Um item do carrinho não existe mais. Remova-o e tente novamente.';
      end if;

      select * into v_tamanho from produto_tamanhos
        where id = (v_item->>'tamanho_id')::uuid and produto_id = v_produto.id;
      if v_tamanho.id is null then
        raise exception 'Um item do carrinho não existe mais. Remova-o e tente novamente.';
      end if;
      v_preco := v_tamanho.preco;
      v_tamanho_nome := v_tamanho.nome;
    else
      v_preco := v_produto.preco;
    end if;

    -- promoção vigente (maior percentual) sobre o preço unitário
    v_preco := round(
      v_preco * (1 - percentual_promocao(p_loja_id, v_produto.id, v_produto.categoria) / 100),
      2
    );

    insert into pedido_itens (pedido_id, produto_id, nome_produto_no_momento, tamanho_nome, quantidade, preco_no_momento, observacoes)
    values (
      v_pedido_id, v_produto.id, v_produto.nome, v_tamanho_nome,
      (v_item->>'quantidade')::int, v_preco, v_item->>'observacoes'
    );

    v_total := v_total + v_preco * (v_item->>'quantidade')::int;
  end loop;

  update pedidos set valor_total = v_total where id = v_pedido_id;

  return v_pedido_id;
end;
$$;

grant execute on function criar_pedido(uuid, jsonb, text, text) to authenticated;
