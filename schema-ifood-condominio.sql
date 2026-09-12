-- ================================================================
-- MINI-IFOOD DO CONDOMÍNIO — Schema de pedidos (v2, com login)
-- Rode este script no SQL Editor do Supabase.
-- Revise antes de aplicar em produção — não foi testado ainda.
-- ================================================================

create extension if not exists pgcrypto;

-- ----------------------------------------------------------------
-- PERFIS (dados do cliente/admin, ligados 1:1 com auth.users do Supabase)
-- ----------------------------------------------------------------
create table perfis (
  id uuid primary key references auth.users(id) on delete cascade,
  nome text not null,
  sobrenome text not null,
  celular text unique not null,
  is_admin boolean not null default false, -- marque manualmente true pro dono do food truck
  notificacoes_cardapio boolean not null default false,
  criado_em timestamptz not null default now()
);

-- Cria o perfil automaticamente quando alguém completa o cadastro (Supabase Auth signUp),
-- lendo nome/cpf/celular que o app deve enviar em options.data no momento do signUp.
-- Conferir, na hora de implementar, se o nome do campo (raw_user_meta_data) e a
-- forma de passar metadata no signUp continuam iguais na versão atual do Supabase.
create or replace function handle_new_user()
returns trigger
language plpgsql
security definer
as $$
begin
  insert into perfis (id, nome, sobrenome, celular)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'nome', ''),
    coalesce(new.raw_user_meta_data->>'sobrenome', ''),
    coalesce(new.raw_user_meta_data->>'celular', '')
  );
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function handle_new_user();

-- ----------------------------------------------------------------
-- PRODUTOS (cardápio)
-- ----------------------------------------------------------------
create table produtos (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  descricao text,
  categoria text,
  preco numeric(10,2) not null check (preco >= 0),
  imagem_url text,
  disponivel_hoje boolean not null default true,
  ativo boolean not null default true,
  criado_em timestamptz not null default now()
);

-- ----------------------------------------------------------------
-- PEDIDOS
-- ----------------------------------------------------------------
create table pedidos (
  id uuid primary key default gen_random_uuid(),
  cliente_id uuid not null references perfis(id),
  status text not null default 'aguardando_pagamento'
    check (status in ('aguardando_pagamento','recebido','em_preparo','finalizado','cancelado')),
  valor_total numeric(10,2) not null default 0,
  pagamento_gateway text not null default 'mercado_pago',
  pagamento_referencia text,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

create index idx_pedidos_status on pedidos (status);
create index idx_pedidos_cliente on pedidos (cliente_id);

-- ----------------------------------------------------------------
-- ITENS DO PEDIDO
-- ----------------------------------------------------------------
create table pedido_itens (
  id uuid primary key default gen_random_uuid(),
  pedido_id uuid not null references pedidos(id) on delete cascade,
  produto_id uuid not null references produtos(id),
  nome_produto_no_momento text not null,
  quantidade int not null check (quantidade > 0),
  preco_no_momento numeric(10,2) not null,
  observacoes text
);

-- ----------------------------------------------------------------
-- INSCRIÇÕES PUSH (notificação do site)
-- ----------------------------------------------------------------
create table push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  cliente_id uuid not null references perfis(id),
  endpoint text not null,
  p256dh text not null,
  auth text not null,
  criado_em timestamptz not null default now(),
  unique (cliente_id, endpoint)
);

-- ================================================================
-- FUNÇÃO AUXILIAR: is_admin() — usada nas policies abaixo
-- ================================================================
create or replace function is_admin()
returns boolean
language sql
security definer
stable
as $$
  select coalesce((select is_admin from perfis where id = auth.uid()), false);
$$;

-- ================================================================
-- SEGURANÇA (Row Level Security)
-- ================================================================
alter table perfis enable row level security;
alter table produtos enable row level security;
alter table pedidos enable row level security;
alter table pedido_itens enable row level security;
alter table push_subscriptions enable row level security;

-- perfis: cada um vê e edita o próprio; admin vê todos
create policy "perfis: dono le e edita o proprio" on perfis
  for all using (auth.uid() = id);
create policy "perfis: admin le todos" on perfis
  for select using (is_admin());

-- produtos: cardápio é público pra quem está logado ver; admin gerencia
create policy "produtos: leitura publica" on produtos
  for select using (ativo = true);
create policy "produtos: admin total" on produtos
  for all using (is_admin());

-- pedidos: cliente vê só os próprios; admin vê e gerencia todos (exceto os
-- ainda não pagos, que ficam de fora pela view vw_pedidos_admin abaixo)
create policy "pedidos: cliente ve os proprios" on pedidos
  for select using (auth.uid() = cliente_id);
create policy "pedidos: admin gerencia" on pedidos
  for all using (is_admin());

create policy "pedido_itens: cliente ve os proprios" on pedido_itens
  for select using (exists (select 1 from pedidos p where p.id = pedido_itens.pedido_id and p.cliente_id = auth.uid()));
create policy "pedido_itens: admin le" on pedido_itens
  for select using (is_admin());

create policy "push_subscriptions: dono gerencia o proprio" on push_subscriptions
  for all using (auth.uid() = cliente_id);
create policy "push_subscriptions: admin le" on push_subscriptions
  for select using (is_admin());

-- ================================================================
-- FUNÇÃO: resolver identificador de login (celular/e-mail) → e-mail real
-- Usada pelo app ANTES de chamar o login de verdade do Supabase Auth.
-- CUIDADO: esse tipo de busca pode, em teoria, ser usada pra descobrir se um
-- celular está cadastrado (retorna algo vs. null). Se isso for uma
-- preocupação, vale adicionar limite de tentativas no app.
-- ================================================================
create or replace function buscar_email_login(p_identificador text)
returns text
language plpgsql
security definer
as $$
declare
  v_email text;
begin
  if p_identificador ~ '^[^@]+@[^@]+\.[^@]+$' then
    return p_identificador;
  end if;

  select u.email into v_email
  from perfis p join auth.users u on u.id = p.id
  where p.celular = p_identificador
  limit 1;

  return v_email;
end;
$$;

grant execute on function buscar_email_login(text) to anon;

-- ================================================================
-- FUNÇÃO: criar pedido (cliente precisa estar logado)
-- p_itens: array json, ex: [{"produto_id":"...","quantidade":2,"observacoes":"sem cebola"}]
-- ================================================================
create or replace function criar_pedido(p_itens jsonb)
returns uuid
language plpgsql
security definer
as $$
declare
  v_pedido_id uuid;
  v_total numeric(10,2) := 0;
  v_item jsonb;
  v_produto produtos%rowtype;
begin
  if auth.uid() is null then
    raise exception 'É necessário estar logado para fazer um pedido';
  end if;

  insert into pedidos (cliente_id, status, valor_total)
  values (auth.uid(), 'aguardando_pagamento', 0)
  returning id into v_pedido_id;

  for v_item in select * from jsonb_array_elements(p_itens) loop
    select * into v_produto from produtos
      where id = (v_item->>'produto_id')::uuid and ativo = true and disponivel_hoje = true;

    if v_produto.id is null then
      raise exception 'Produto indisponível: %', v_item->>'produto_id';
    end if;

    insert into pedido_itens (pedido_id, produto_id, nome_produto_no_momento, quantidade, preco_no_momento, observacoes)
    values (
      v_pedido_id, v_produto.id, v_produto.nome,
      (v_item->>'quantidade')::int, v_produto.preco, v_item->>'observacoes'
    );

    v_total := v_total + v_produto.preco * (v_item->>'quantidade')::int;
  end loop;

  update pedidos set valor_total = v_total where id = v_pedido_id;

  -- NOTA: a criação da cobrança no Mercado Pago acontece na camada de
  -- aplicação, usando v_pedido_id como referência externa. Ainda não escrevi
  -- essa parte — vou checar a documentação atual do Mercado Pago antes.
  return v_pedido_id;
end;
$$;

grant execute on function criar_pedido(jsonb) to authenticated;

-- ================================================================
-- FUNÇÃO: confirmar pagamento (chamada pelo backend a partir do webhook
-- do Mercado Pago — não exposta ao público)
-- ================================================================
create or replace function confirmar_pagamento_pedido(p_id uuid, p_referencia text)
returns void
language plpgsql
security definer
as $$
begin
  update pedidos
  set status = 'recebido', pagamento_referencia = p_referencia, atualizado_em = now()
  where id = p_id and status = 'aguardando_pagamento';
end;
$$;

-- ================================================================
-- FUNÇÃO: admin avança o status do pedido
-- ================================================================
create or replace function atualizar_status_pedido(p_id uuid, p_novo_status text)
returns void
language plpgsql
security definer
as $$
begin
  if not is_admin() then
    raise exception 'Apenas o admin pode alterar o status do pedido';
  end if;
  if p_novo_status not in ('em_preparo','finalizado','cancelado') then
    raise exception 'Status inválido: %', p_novo_status;
  end if;

  update pedidos set status = p_novo_status, atualizado_em = now() where id = p_id;

  -- NOTA: o disparo da notificação (push + WhatsApp) quando o status vira
  -- 'finalizado' acontece na camada de aplicação — ainda não escrevi isso.
end;
$$;

grant execute on function atualizar_status_pedido(uuid, text) to authenticated;

-- ================================================================
-- FUNÇÃO: cliente atualiza preferência de notificação de novidades
-- ================================================================
create or replace function atualizar_preferencia_notificacao(p_notificacoes boolean)
returns void
language plpgsql
security definer
as $$
begin
  update perfis set notificacoes_cardapio = p_notificacoes where id = auth.uid();
end;
$$;

grant execute on function atualizar_preferencia_notificacao(boolean) to authenticated;

-- ================================================================
-- VIEW: pedidos visíveis pro admin (só os que já foram pagos)
-- ================================================================
create or replace view vw_pedidos_admin as
select * from pedidos where status <> 'aguardando_pagamento';

revoke all on vw_pedidos_admin from public, anon;
grant select on vw_pedidos_admin to authenticated;
