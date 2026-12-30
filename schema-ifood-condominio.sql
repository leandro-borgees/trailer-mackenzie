-- ================================================================
-- TRAILLER — schema multi-tenant (SaaS de pedidos)
--
-- Snapshot real do banco de produção (projeto Supabase
-- "Trailer Vila Mackenzie", ref ggixuniprvuulopbdtgs), gerado a partir do
-- schema efetivo do Postgres em 2026-09-23. NÃO é o histórico de migrations
-- (esse fica no próprio Supabase, `list_migrations` via MCP) — é uma foto
-- do estado atual, útil como referência e pra recriar o banco do zero se
-- precisar (ex: projeto novo, ambiente de teste).
--
-- Cada loja é um tenant isolado por `loja_id`. NUNCA usar
-- `auth.role() = 'authenticated'` sozinho pra proteger dado de admin — usar
-- sempre `is_admin_da_loja(loja_id)` ou `is_super_admin()`.
-- ================================================================

create extension if not exists pgcrypto;

-- ----------------------------------------------------------------
-- LOJAS (tenants)
-- ----------------------------------------------------------------
create table lojas (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  nome text not null,
  ativa boolean not null default true,
  cor_primaria text not null default '#4a2c1d' check (cor_primaria ~ '^#[0-9a-fA-F]{6}$'),
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

-- ----------------------------------------------------------------
-- PERFIS (dados do cliente/admin, ligados 1:1 com auth.users do Supabase)
-- ----------------------------------------------------------------
create table perfis (
  id uuid primary key references auth.users(id) on delete cascade,
  nome text not null,
  sobrenome text not null,
  celular text unique not null,
  is_admin boolean not null default false,
  is_super_admin boolean not null default false,
  notificacoes_cardapio boolean not null default false,
  criado_em timestamptz not null default now()
);

-- Cria o perfil automaticamente quando alguém completa o cadastro (Supabase
-- Auth signUp), lendo nome/sobrenome/celular de options.data no signUp.
create or replace function handle_new_user()
returns trigger
language plpgsql
security definer
set search_path to 'public'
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
-- LOJA_ADMINS (vincula um perfil como admin de uma loja — N:N)
-- ----------------------------------------------------------------
create table loja_admins (
  loja_id uuid not null references lojas(id),
  perfil_id uuid not null references perfis(id),
  criado_em timestamptz not null default now(),
  primary key (loja_id, perfil_id)
);

-- ----------------------------------------------------------------
-- LOJA_CONFIG (config pública por loja: aberto/fechado, gateway ativo)
-- ----------------------------------------------------------------
create table loja_config (
  loja_id uuid primary key references lojas(id),
  aberto boolean not null default true,
  gateway_pagamento_ativo text not null default 'pagbank'
    check (gateway_pagamento_ativo in ('pagbank', 'mercado_pago')),
  mercadopago_public_key text,
  -- tempo médio de preparo (minutos) usado pra calcular pedidos.pronto_estimado_em
  tempo_preparo_minutos int not null default 20 check (tempo_preparo_minutos > 0),
  atualizado_em timestamptz not null default now()
);

-- ----------------------------------------------------------------
-- CONFIGURACOES_PAGAMENTO_SECRETAS (tokens de gateway por loja — só admin
-- da loja lê/atualiza; nunca exposto ao client além da própria loja)
-- ----------------------------------------------------------------
create table configuracoes_pagamento_secretas (
  loja_id uuid primary key references lojas(id),
  pagbank_token text,
  pagbank_ambiente text not null default 'sandbox'
    check (pagbank_ambiente in ('sandbox', 'producao')),
  mercadopago_access_token text,
  mercadopago_webhook_secret text,
  atualizado_em timestamptz not null default now()
);

-- ----------------------------------------------------------------
-- PRODUTOS (cardápio, por loja)
-- ----------------------------------------------------------------
create table produtos (
  id uuid primary key default gen_random_uuid(),
  loja_id uuid not null references lojas(id),
  nome text not null,
  descricao text,
  categoria text,
  preco numeric(10,2) not null check (preco >= 0),
  imagem_url text,
  disponivel_hoje boolean not null default true,
  ativo boolean not null default true,
  criado_em timestamptz not null default now(),
  gerenciar_estoque boolean not null default false,
  estoque_quantidade integer check (estoque_quantidade >= 0)
);

create index idx_produtos_loja_id on produtos (loja_id);

-- ----------------------------------------------------------------
-- PRODUTO_TAMANHOS (variação de preço por tamanho, opcional por produto)
-- ----------------------------------------------------------------
create table produto_tamanhos (
  id uuid primary key default gen_random_uuid(),
  produto_id uuid not null references produtos(id),
  nome text not null,
  preco numeric(10,2) not null check (preco > 0),
  ordem int not null default 0,
  criado_em timestamptz not null default now()
);

create index idx_produto_tamanhos_produto_id on produto_tamanhos (produto_id);

-- ----------------------------------------------------------------
-- PEDIDOS
-- ----------------------------------------------------------------
create table pedidos (
  id uuid primary key default gen_random_uuid(),
  loja_id uuid not null references lojas(id),
  cliente_id uuid not null references perfis(id),
  status text not null default 'aguardando_pagamento'
    check (status in ('aguardando_pagamento','recebido','em_preparo','finalizado','cancelado')),
  valor_total numeric(10,2) not null default 0,
  pagamento_gateway text not null default 'pagbank',
  pagamento_metodo text check (pagamento_metodo in ('pix', 'debito', 'credito')),
  pagamento_referencia text,
  -- calculado por atualizar_status_pedido quando o status vira 'em_preparo'
  -- (now() + loja_config.tempo_preparo_minutos) — nulo antes disso.
  pronto_estimado_em timestamptz,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

create index idx_pedidos_loja_id on pedidos (loja_id);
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
  tamanho_nome text,
  quantidade int not null check (quantidade > 0),
  preco_no_momento numeric(10,2) not null,
  preco_original numeric(10,2), -- preço unitário sem promoção (2026-10-17); nulo em pedidos antigos e do iFood
  observacoes text
);

create index idx_pedido_itens_pedido_id on pedido_itens (pedido_id);
create index idx_pedido_itens_produto_id on pedido_itens (produto_id);

-- ----------------------------------------------------------------
-- INSCRIÇÕES PUSH (notificação do site, por loja)
-- ----------------------------------------------------------------
create table push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  loja_id uuid not null references lojas(id),
  cliente_id uuid not null references perfis(id),
  endpoint text not null,
  p256dh text not null,
  auth text not null,
  criado_em timestamptz not null default now(),
  unique (cliente_id, loja_id, endpoint)
);

create index idx_push_subscriptions_loja_id on push_subscriptions (loja_id);

-- ----------------------------------------------------------------
-- PERFIS_MERCADOPAGO_CLIENTES (customer_id do Mercado Pago salvo por
-- loja, pra reaproveitar cartão salvo em pedidos futuros na mesma loja)
-- ----------------------------------------------------------------
create table perfis_mercadopago_clientes (
  perfil_id uuid not null references perfis(id),
  loja_id uuid not null references lojas(id),
  mercadopago_customer_id text not null,
  criado_em timestamptz not null default now(),
  primary key (perfil_id, loja_id)
);

create index idx_perfis_mercadopago_clientes_loja_id on perfis_mercadopago_clientes (loja_id);
create index idx_loja_admins_perfil_id on loja_admins (perfil_id);

-- ================================================================
-- FUNÇÕES AUXILIARES DE PERMISSÃO (usadas nas policies abaixo)
-- ================================================================

-- admin legado (pré multi-tenant) — mantido só pra push_subscriptions.
create or replace function is_admin()
returns boolean
language sql
stable security definer
set search_path to 'public'
as $$
  select coalesce((select is_admin from perfis where id = auth.uid()), false);
$$;

create or replace function is_super_admin()
returns boolean
language sql
stable security definer
set search_path to 'public'
as $$
  select coalesce((select is_super_admin from perfis where id = auth.uid()), false);
$$;

create or replace function is_admin_da_loja(p_loja_id uuid)
returns boolean
language sql
stable security definer
set search_path to 'public'
as $$
  select
    coalesce((select is_super_admin from perfis where id = auth.uid()), false)
    or exists (select 1 from loja_admins where loja_id = p_loja_id and perfil_id = auth.uid());
$$;

-- ================================================================
-- SEGURANÇA (Row Level Security)
-- ================================================================
alter table lojas enable row level security;
alter table perfis enable row level security;
alter table loja_admins enable row level security;
alter table loja_config enable row level security;
alter table configuracoes_pagamento_secretas enable row level security;
alter table produtos enable row level security;
alter table produto_tamanhos enable row level security;
alter table pedidos enable row level security;
alter table pedido_itens enable row level security;
alter table push_subscriptions enable row level security;
alter table perfis_mercadopago_clientes enable row level security;

-- lojas: leitura pública só de lojas ativas; super admin vê e escreve tudo
create policy "lojas: leitura publica de ativas, super admin ve tudo" on lojas
  for select using (ativa = true or is_super_admin());
create policy "lojas: super admin insere" on lojas
  for insert with check (is_super_admin());
create policy "lojas: super admin atualiza" on lojas
  for update using (is_super_admin()) with check (is_super_admin());
create policy "lojas: super admin remove" on lojas
  for delete using (is_super_admin());

-- perfis: dono le/edita o proprio; super admin ve tudo; admin de loja ve
-- perfil de cliente que ja fez pedido na loja dele (sem vazar entre lojas)
create policy "perfis: select" on perfis
  for select using (
    id = (select auth.uid())
    or is_super_admin()
    or exists (
      select 1 from pedidos p join loja_admins la on la.loja_id = p.loja_id
      where p.cliente_id = perfis.id and la.perfil_id = (select auth.uid())
    )
  );
create policy "perfis: dono insere" on perfis
  for insert with check ((select auth.uid()) = id);
create policy "perfis: dono atualiza" on perfis
  for update using ((select auth.uid()) = id) with check ((select auth.uid()) = id);
create policy "perfis: dono remove" on perfis
  for delete using ((select auth.uid()) = id);

-- loja_admins: cada um ve suas proprias vinculacoes; so super admin escreve
create policy "loja_admins: cada um ve suas proprias vinculacoes" on loja_admins
  for select using (perfil_id = (select auth.uid()) or is_super_admin());
create policy "loja_admins: super admin insere" on loja_admins
  for insert with check (is_super_admin());
create policy "loja_admins: super admin atualiza" on loja_admins
  for update using (is_super_admin()) with check (is_super_admin());
create policy "loja_admins: super admin remove" on loja_admins
  for delete using (is_super_admin());

-- loja_config: leitura publica (app cliente precisa saber se ta aberto);
-- so admin da loja atualiza
create policy "loja_config: leitura publica" on loja_config
  for select using (true);
create policy "loja_config: admin da loja atualiza" on loja_config
  for update using (is_admin_da_loja(loja_id));

-- configuracoes_pagamento_secretas: só admin da própria loja lê/atualiza
create policy "configuracoes_pagamento_secretas: admin da loja le" on configuracoes_pagamento_secretas
  for select using (is_admin_da_loja(loja_id));
create policy "configuracoes_pagamento_secretas: admin da loja atualiza" on configuracoes_pagamento_secretas
  for update using (is_admin_da_loja(loja_id));

-- produtos: cardápio ativo é público; admin da loja gerencia o proprio
create policy "produtos: select" on produtos
  for select using (is_admin_da_loja(loja_id) or ativo = true);
create policy "produtos: admin da loja insere" on produtos
  for insert with check (is_admin_da_loja(loja_id));
create policy "produtos: admin da loja atualiza" on produtos
  for update using (is_admin_da_loja(loja_id));
create policy "produtos: admin da loja remove" on produtos
  for delete using (is_admin_da_loja(loja_id));

-- produto_tamanhos: leitura publica; admin da loja dona do produto gerencia
create policy "produto_tamanhos: leitura publica" on produto_tamanhos
  for select using (true);
create policy "produto_tamanhos: admin da loja insere" on produto_tamanhos
  for insert with check (is_admin_da_loja((select produtos.loja_id from produtos where produtos.id = produto_tamanhos.produto_id)));
create policy "produto_tamanhos: admin da loja atualiza" on produto_tamanhos
  for update using (is_admin_da_loja((select produtos.loja_id from produtos where produtos.id = produto_tamanhos.produto_id)))
  with check (is_admin_da_loja((select produtos.loja_id from produtos where produtos.id = produto_tamanhos.produto_id)));
create policy "produto_tamanhos: admin da loja remove" on produto_tamanhos
  for delete using (is_admin_da_loja((select produtos.loja_id from produtos where produtos.id = produto_tamanhos.produto_id)));

-- pedidos: cliente ve so os proprios; admin da loja ve/gerencia os da loja dele
create policy "pedidos: select" on pedidos
  for select using (is_admin_da_loja(loja_id) or (select auth.uid()) = cliente_id);
create policy "pedidos: admin da loja insere" on pedidos
  for insert with check (is_admin_da_loja(loja_id));
create policy "pedidos: admin da loja atualiza" on pedidos
  for update using (is_admin_da_loja(loja_id));
create policy "pedidos: admin da loja remove" on pedidos
  for delete using (is_admin_da_loja(loja_id));

create policy "pedido_itens: select" on pedido_itens
  for select using (
    exists (
      select 1 from pedidos p
      where p.id = pedido_itens.pedido_id
        and (is_admin_da_loja(p.loja_id) or p.cliente_id = (select auth.uid()))
    )
  );

-- push_subscriptions: dono gerencia a propria inscricao; admin (legado) le
create policy "push_subscriptions: select" on push_subscriptions
  for select using (is_admin() or (select auth.uid()) = cliente_id);
create policy "push_subscriptions: dono insere" on push_subscriptions
  for insert with check ((select auth.uid()) = cliente_id);
create policy "push_subscriptions: dono atualiza" on push_subscriptions
  for update using ((select auth.uid()) = cliente_id) with check ((select auth.uid()) = cliente_id);
create policy "push_subscriptions: dono remove" on push_subscriptions
  for delete using ((select auth.uid()) = cliente_id);

-- perfis_mercadopago_clientes: dono ve o proprio; sem policy de update/delete
-- (protecao intencional — customer_id so é gravado via RPC, nunca editado)
create policy "perfis_mp: dono ve o proprio" on perfis_mercadopago_clientes
  for select using (perfil_id = (select auth.uid()));

-- ================================================================
-- FUNÇÃO: resolver identificador de login (celular/e-mail) → e-mail real
-- Usada pelo app ANTES de chamar o login de verdade do Supabase Auth.
-- ================================================================
create or replace function buscar_email_login(p_identificador text)
returns text
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_email text;
  v_so_digitos text;
begin
  if p_identificador ~ '^[^@]+@[^@]+\.[^@]+$' then
    return p_identificador;
  end if;

  v_so_digitos := regexp_replace(p_identificador, '\D', '', 'g');

  select u.email into v_email
  from perfis p join auth.users u on u.id = p.id
  where regexp_replace(p.celular, '\D', '', 'g') = v_so_digitos
  limit 1;

  return v_email;
end;
$$;

grant execute on function buscar_email_login(text) to anon;

-- ================================================================
-- FUNÇÃO: super admin cadastra uma loja nova
-- ================================================================
create or replace function criar_loja(p_nome text, p_slug text)
returns uuid
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_loja_id uuid;
begin
  if not is_super_admin() then
    raise exception 'Apenas o super admin pode criar lojas.';
  end if;

  insert into lojas (nome, slug) values (p_nome, p_slug) returning id into v_loja_id;
  insert into loja_config (loja_id, aberto) values (v_loja_id, false);
  insert into configuracoes_pagamento_secretas (loja_id) values (v_loja_id);

  return v_loja_id;
end;
$$;

-- ================================================================
-- FUNÇÃO: admin da loja atualiza a cor de destaque (branding)
-- ================================================================
create or replace function atualizar_branding_loja(p_loja_id uuid, p_cor_primaria text)
returns void
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  if not is_admin_da_loja(p_loja_id) then
    raise exception 'Apenas o admin da loja pode alterar a marca.';
  end if;
  if p_cor_primaria !~ '^#[0-9a-fA-F]{6}$' then
    raise exception 'Cor inválida.';
  end if;
  update lojas set cor_primaria = p_cor_primaria, atualizado_em = now() where id = p_loja_id;
end;
$$;

-- ================================================================
-- FUNÇÃO: criar pedido (cliente precisa estar logado)
-- p_itens: array json, ex:
--   [{"produto_id":"...","tamanho_id":null,"quantidade":2,"observacoes":"sem cebola"}]
-- A defesa real contra loja_id forjado no client é a checagem
-- "loja_id = p_loja_id" na busca do produto: produto de outra loja
-- simplesmente não é encontrado e o pedido falha.
-- ================================================================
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

    insert into pedido_itens (pedido_id, produto_id, nome_produto_no_momento, tamanho_nome, quantidade, preco_no_momento, observacoes)
    values (
      v_pedido_id, v_produto.id, v_produto.nome, v_tamanho_nome,
      (v_item->>'quantidade')::int, v_preco, v_item->>'observacoes'
    );

    v_total := v_total + v_preco * (v_item->>'quantidade')::int;
  end loop;

  update pedidos set valor_total = v_total where id = v_pedido_id;

  -- NOTA: a criação da cobrança no gateway (Mercado Pago/PagBank) acontece
  -- na camada de aplicação, usando v_pedido_id como referência externa.
  return v_pedido_id;
end;
$$;

grant execute on function criar_pedido(uuid, jsonb, text, text) to authenticated;

-- ================================================================
-- FUNÇÃO: confirmar pagamento (chamada pelo backend a partir do webhook
-- do gateway de pagamento — não exposta ao público)
-- ================================================================
create or replace function confirmar_pagamento_pedido(p_id uuid, p_referencia text)
returns void
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  -- pedido pago já entra em preparo (sem etapa de aceite) e a previsão de
  -- retirada começa a contar na hora, igual atualizar_status_pedido faz.
  update pedidos p
  set status = 'em_preparo',
      pagamento_referencia = p_referencia,
      pronto_estimado_em = now() + make_interval(
        mins => coalesce((select tempo_preparo_minutos from loja_config where loja_id = p.loja_id), 20)
      ),
      atualizado_em = now()
  where p.id = p_id and p.status = 'aguardando_pagamento';
end;
$$;

-- ================================================================
-- FUNÇÃO: admin da loja avança o status do pedido
-- ================================================================
create or replace function atualizar_status_pedido(p_id uuid, p_novo_status text)
returns void
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_loja_id uuid;
  v_tempo_preparo int;
begin
  select loja_id into v_loja_id from pedidos where id = p_id;
  if v_loja_id is null then
    raise exception 'Pedido não encontrado';
  end if;

  if not is_admin_da_loja(v_loja_id) then
    raise exception 'Apenas o admin da loja pode alterar o status do pedido';
  end if;
  if p_novo_status not in ('em_preparo','finalizado','retirado','cancelado') then
    raise exception 'Status inválido: %', p_novo_status;
  end if;

  -- ao entrar em preparo, calcula a previsão de horário mostrada ao
  -- cliente, usando o tempo médio configurado pela loja.
  if p_novo_status = 'em_preparo' then
    select tempo_preparo_minutos into v_tempo_preparo from loja_config where loja_id = v_loja_id;
    update pedidos
    set status = p_novo_status,
        pronto_estimado_em = now() + make_interval(mins => coalesce(v_tempo_preparo, 20)),
        atualizado_em = now()
    where id = p_id;
  else
    update pedidos set status = p_novo_status, atualizado_em = now() where id = p_id;
  end if;

  -- NOTA: o disparo da notificação (push + WhatsApp) quando o status vira
  -- 'finalizado' acontece na camada de aplicação.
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
set search_path to 'public'
as $$
begin
  update perfis set notificacoes_cardapio = p_notificacoes where id = auth.uid();
end;
$$;

grant execute on function atualizar_preferencia_notificacao(boolean) to authenticated;

-- ================================================================
-- FUNÇÃO: salva o customer_id do Mercado Pago pra reaproveitar cartão
-- salvo em pedidos futuros na mesma loja
-- ================================================================
create or replace function definir_mercadopago_customer_id(p_loja_id uuid, p_customer_id text)
returns void
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  if auth.uid() is null then
    raise exception 'Não autenticado';
  end if;

  insert into perfis_mercadopago_clientes (perfil_id, loja_id, mercadopago_customer_id)
  values (auth.uid(), p_loja_id, p_customer_id)
  on conflict (perfil_id, loja_id) do nothing;
end;
$$;

-- ================================================================
-- VIEW: pedidos visíveis pro admin (só os que já foram pagos)
-- security_invoker garante que a view respeita a RLS de `pedidos` do
-- usuário que consulta, em vez de rodar com o dono da view.
-- ================================================================
create view vw_pedidos_admin
with (security_invoker = true) as
select id, cliente_id, status, valor_total, pagamento_gateway, pagamento_metodo,
       pagamento_referencia, criado_em, atualizado_em, loja_id, pronto_estimado_em
from pedidos
where status <> 'aguardando_pagamento';

grant select on vw_pedidos_admin to authenticated;

-- ================================================================
-- STORAGE: bucket público de imagens de produto, isolado por loja via
-- prefixo <loja_id>/ no path do arquivo
-- ================================================================
insert into storage.buckets (id, name, public) values ('produtos-imagens', 'produtos-imagens', true)
on conflict (id) do nothing;

create policy "produtos-imagens: admin da loja insere" on storage.objects
  for insert with check (bucket_id = 'produtos-imagens' and is_admin_da_loja((split_part(name, '/', 1))::uuid));
create policy "produtos-imagens: admin da loja atualiza" on storage.objects
  for update using (bucket_id = 'produtos-imagens' and is_admin_da_loja((split_part(name, '/', 1))::uuid));
create policy "produtos-imagens: admin da loja remove" on storage.objects
  for delete using (bucket_id = 'produtos-imagens' and is_admin_da_loja((split_part(name, '/', 1))::uuid));

-- ================================================================
-- CRM / FINANÇAS / MARKETING (painel administrativo)
-- ================================================================

-- CLIENTES_LOJA: resumo por (loja, cliente) — mantido por trigger em
-- pedidos, nunca escrito direto pela aplicação.
create table clientes_loja (
  loja_id uuid not null references lojas(id),
  cliente_id uuid not null references perfis(id),
  pedidos int not null default 0,
  total_gasto numeric(10,2) not null default 0,
  primeiro_pedido_em timestamptz,
  ultimo_pedido_em timestamptz,
  atualizado_em timestamptz not null default now(),
  primary key (loja_id, cliente_id)
);

create index idx_clientes_loja_loja_id on clientes_loja (loja_id);

alter table clientes_loja enable row level security;

create policy "clientes_loja: admin da loja le" on clientes_loja
  for select using (is_admin_da_loja(loja_id));

-- TRANSACOES: um registro por pedido pago, com taxa e valor líquido do
-- gateway (taxa_gateway fica em 0 até algum webhook passar a informá-la).
-- Mantida pelo mesmo trigger de clientes_loja.
create table transacoes (
  id uuid primary key default gen_random_uuid(),
  pedido_id uuid not null unique references pedidos(id),
  loja_id uuid not null references lojas(id),
  cliente_id uuid not null references perfis(id),
  valor numeric(10,2) not null,
  taxa_gateway numeric(10,2) not null default 0,
  valor_liquido numeric(10,2) generated always as (valor - taxa_gateway) stored,
  gateway text not null,
  metodo text,
  status text not null,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

create index idx_transacoes_loja_id on transacoes (loja_id);

alter table transacoes enable row level security;

create policy "transacoes: admin da loja le" on transacoes
  for select using (is_admin_da_loja(loja_id));

-- TRIGGER: sincroniza clientes_loja e transacoes sempre que um pedido sai
-- do estado aguardando_pagamento (ou muda de status depois disso).
-- SECURITY DEFINER pra escrever nas duas tabelas mesmo quando quem disparou
-- o UPDATE foi o cliente (via criar_pedido) ou o admin (via
-- atualizar_status_pedido) — mesmo padrão das outras funções. EXECUTE
-- revogado de anon/authenticated: só o trigger deve chamar isso, nunca via
-- RPC direta.
create or replace function sincroniza_cliente_e_transacao_pedido()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  if new.status = 'aguardando_pagamento' then
    return new;
  end if;

  insert into transacoes (pedido_id, loja_id, cliente_id, valor, gateway, metodo, status)
  values (new.id, new.loja_id, new.cliente_id, new.valor_total, new.pagamento_gateway, new.pagamento_metodo, new.status)
  on conflict (pedido_id) do update
    set valor = excluded.valor,
        gateway = excluded.gateway,
        metodo = excluded.metodo,
        status = excluded.status,
        atualizado_em = now();

  insert into clientes_loja (loja_id, cliente_id, pedidos, total_gasto, primeiro_pedido_em, ultimo_pedido_em)
  values (new.loja_id, new.cliente_id, 1, new.valor_total, new.criado_em, new.criado_em)
  on conflict (loja_id, cliente_id) do update
    set pedidos = (
          select count(*) from pedidos
          where loja_id = new.loja_id and cliente_id = new.cliente_id and status <> 'aguardando_pagamento'
        ),
        total_gasto = (
          select coalesce(sum(valor_total), 0) from pedidos
          where loja_id = new.loja_id and cliente_id = new.cliente_id and status <> 'aguardando_pagamento'
        ),
        ultimo_pedido_em = greatest(clientes_loja.ultimo_pedido_em, new.criado_em),
        atualizado_em = now();

  return new;
end;
$$;

create trigger trg_sincroniza_cliente_e_transacao
  after insert or update of status on pedidos
  for each row execute function sincroniza_cliente_e_transacao_pedido();

revoke execute on function sincroniza_cliente_e_transacao_pedido() from public, anon, authenticated;

-- CAMPANHAS: única tabela de verdade nova dessa leva (as outras duas são
-- resumo derivado de pedidos) — não existe nada equivalente pra derivar.
create table campanhas (
  id uuid primary key default gen_random_uuid(),
  loja_id uuid not null references lojas(id),
  nome text not null,
  tipo text not null default 'promocao'
    check (tipo in ('promocao','recuperacao','novidade','relacionamento')),
  publico_alvo text not null default 'todos'
    check (publico_alvo in ('todos','inativos_30_dias','recorrentes','aniversariantes')),
  canal text check (canal in ('whatsapp','push','notificacao')),
  mensagem text,
  status text not null default 'rascunho'
    check (status in ('rascunho','agendada','ativa','concluida','cancelada')),
  agendada_para timestamptz,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

create index idx_campanhas_loja_id on campanhas (loja_id);

alter table campanhas enable row level security;

create policy "campanhas: admin da loja gerencia" on campanhas
  for all using (is_admin_da_loja(loja_id)) with check (is_admin_da_loja(loja_id));

-- CLIENTES_MANUAIS: cadastro feito pelo lojista, sem login (migration 2026-09-26_clientes_manuais).
create table clientes_manuais (
  id uuid primary key default gen_random_uuid(),
  loja_id uuid not null references lojas(id),
  nome text not null check (length(trim(nome)) > 0),
  celular text,
  email text,
  endereco text, -- migration 2027-01-25_clientes_manuais_endereco
  observacoes text,
  cpf text, -- migration 2027-01-32_clientes_manuais_cpf_nascimento, sem validação de dígito
  data_nascimento date, -- migration 2027-01-32_clientes_manuais_cpf_nascimento
  criado_em timestamptz not null default now()
);

create index idx_clientes_manuais_loja_id on clientes_manuais (loja_id);

alter table clientes_manuais enable row level security;

create policy "clientes_manuais: admin da loja gerencia" on clientes_manuais
  for all using (is_admin_da_loja(loja_id)) with check (is_admin_da_loja(loja_id));

-- PEDIDOS_IMPORTADOS / PEDIDO_ITENS_IMPORTADOS (migration 2027-01-30_importacao_historico_pedidos,
-- + 2027-01-33_pedidos_importados_status_entrega): histórico de pedidos de um sistema anterior
-- (ex.: BigDim), só informativo. NUNCA vira `pedidos`: não passou por pagamento/estoque/nota. Entra
-- em Relatórios/Produtos/Margem/Resultado/Fichas (menos cancelado = true), mas nunca em Caixa nem na
-- reconciliação de gateway.
create table pedidos_importados (
  id uuid primary key default gen_random_uuid(),
  loja_id uuid not null references lojas(id),
  cliente_manual_id uuid references clientes_manuais(id) on delete set null,
  cliente_nome text not null check (length(trim(cliente_nome)) > 0),
  numero_externo text,
  feito_em timestamptz not null,
  valor_total numeric(10,2) not null check (valor_total >= 0),
  forma_pagamento text,
  canal text,
  observacoes text,
  cancelado boolean not null default false,
  endereco_entrega text,
  lote_importacao uuid not null,
  importado_em timestamptz not null default now()
);

create index idx_pedidos_importados_loja_id on pedidos_importados (loja_id, feito_em desc);
create index idx_pedidos_importados_cliente_manual_id on pedidos_importados (cliente_manual_id);
create index idx_pedidos_importados_lote on pedidos_importados (lote_importacao);

create table pedido_itens_importados (
  id uuid primary key default gen_random_uuid(),
  pedido_importado_id uuid not null references pedidos_importados(id) on delete cascade,
  produto_nome text not null check (length(trim(produto_nome)) > 0),
  quantidade numeric(10,2) not null check (quantidade > 0),
  preco_unitario numeric(10,2) not null check (preco_unitario >= 0)
);

create index idx_pedido_itens_importados_pedido_id on pedido_itens_importados (pedido_importado_id);

alter table pedidos_importados enable row level security;
alter table pedido_itens_importados enable row level security;

create policy "pedidos_importados: admin da loja gerencia" on pedidos_importados
  for all using (is_admin_da_loja(loja_id)) with check (is_admin_da_loja(loja_id));

create policy "pedido_itens_importados: admin da loja gerencia" on pedido_itens_importados
  for all using (
    exists (select 1 from pedidos_importados p where p.id = pedido_importado_id and is_admin_da_loja(p.loja_id))
  ) with check (
    exists (select 1 from pedidos_importados p where p.id = pedido_importado_id and is_admin_da_loja(p.loja_id))
  );

-- PROMOCOES (migration 2026-09-26_promocoes): tabela, percentual_promocao() e
-- criar_pedido atualizada; a versão vigente de criar_pedido é a abaixo.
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

-- FISCAL cadastro (migration 2026-09-26_fiscal_cadastro)
-- FISCAL (fase 1: cadastro). Guarda os dados da empresa e os dados fiscais dos
-- produtos que a nota fiscal vai precisar. NÃO há emissão ainda.
-- Regras: nada aqui é pré-preenchido (NCM, CFOP, CST/CSOSN e alíquotas são
-- informados pelo lojista/contador) e nenhum segredo é guardado (certificado
-- digital, senha e CSC ficam fora desta tabela).
create table loja_fiscal (
  loja_id uuid primary key references lojas(id),
  razao_social text,
  nome_fantasia text,
  cnpj text,
  inscricao_estadual text,
  regime_tributario text
    check (regime_tributario in ('mei', 'simples_nacional', 'simples_nacional_excesso', 'regime_normal')),
  cep text,
  logradouro text,
  numero text,
  complemento text,
  bairro text,
  municipio text,
  uf text check (uf is null or length(uf) = 2),
  ambiente text not null default 'homologacao' check (ambiente in ('homologacao', 'producao')),
  -- tipos de nota que a loja emite — hoje só preferência marcada pelo lojista,
  -- sem efeito ainda (emissão depende de conectar um emissor fiscal).
  habilita_nfe boolean not null default false,
  habilita_nfce boolean not null default false,
  habilita_nfse boolean not null default false,
  atualizado_em timestamptz not null default now()
);

alter table loja_fiscal enable row level security;

create policy "loja_fiscal: admin da loja gerencia" on loja_fiscal
  for all using (is_admin_da_loja(loja_id)) with check (is_admin_da_loja(loja_id));

-- Dados fiscais por produto (todos opcionais, sem valor padrão).
alter table produtos
  add column ncm text,
  add column cfop text,
  add column unidade_comercial text,
  add column origem_mercadoria text,
  add column cst_csosn text;

-- WHATSAPP preferencias (migration 2026-09-26_whatsapp_config)
-- WHATSAPP (só preferências). O provedor de envio ainda NÃO foi escolhido, então
-- nada é enviado: aqui ficam o número da loja, as mensagens e o horário de
-- atendimento que o bot vai usar. Nenhum token/credencial é guardado.
create table loja_whatsapp (
  loja_id uuid primary key references lojas(id),
  numero text,
  chatbot_ativo boolean not null default false,
  mensagem_boas_vindas text,
  mensagem_fora_horario text,
  horario_inicio time,
  horario_fim time,
  avisar_pedido_pronto boolean not null default false,
  mensagem_pedido_pronto text,
  atualizado_em timestamptz not null default now(),
  check (horario_inicio is null or horario_fim is null or horario_fim <> horario_inicio)
);

alter table loja_whatsapp enable row level security;

create policy "loja_whatsapp: admin da loja gerencia" on loja_whatsapp
  for all using (is_admin_da_loja(loja_id)) with check (is_admin_da_loja(loja_id));
-- INTEGRAÇÃO iFOOD (fase 1: conexão da loja). Só tabelas novas — nada
-- existente é alterado.

-- Estado da integração, visível ao admin da loja. SEM tokens.
create table loja_integracoes (
  id uuid primary key default gen_random_uuid(),
  loja_id uuid not null references lojas(id),
  provedor text not null check (provedor in ('ifood')),
  status text not null default 'desconectada'
    check (status in ('desconectada','aguardando_autorizacao','conectada','erro')),
  merchant_id text,
  merchant_nome text,
  auto_confirmar boolean not null default true,
  ultimo_polling_em timestamptz,
  ultimo_erro text,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  unique (loja_id, provedor)
);

alter table loja_integracoes enable row level security;

-- Só leitura pro admin da loja. Escrita: apenas service role (rotas de API
-- em /api/integracoes/*, que antes validam is_admin_da_loja).
create policy "loja_integracoes: admin da loja le" on loja_integracoes
  for select using (is_admin_da_loja(loja_id));

-- Segredos (mesmo padrão de configuracoes_pagamento_secretas): RLS ligada e
-- NENHUMA policy -> só a service role lê/escreve.
create table loja_integracoes_secretas (
  loja_id uuid not null references lojas(id),
  provedor text not null check (provedor in ('ifood')),
  user_code text,
  authorization_code_verifier text,
  user_code_expira_em timestamptz,
  access_token text,
  refresh_token text,
  token_expira_em timestamptz,
  -- lojas devolvidas na autorização quando o token enxerga mais de uma
  -- (id + nome, sem segredo) — o admin escolhe qual vincular.
  merchants_pendentes jsonb,
  primary key (loja_id, provedor)
);

alter table loja_integracoes_secretas enable row level security;
-- INTEGRAÇÃO iFOOD (fase 2): pedidos do iFood entram em `pedidos`.
-- Só relaxa/adiciona: pedidos existentes não mudam (origem = 'proprio').

-- PEDIDOS -----------------------------------------------------------------
alter table pedidos alter column cliente_id drop not null;

alter table pedidos
  add column origem text not null default 'proprio' check (origem in ('proprio', 'ifood')),
  add column origem_pedido_id text,          -- id do pedido no iFood
  add column origem_codigo text,             -- código curto exibido (displayId)
  add column cliente_nome_externo text,
  add column cliente_celular_externo text,
  add column origem_dados jsonb;             -- tipo (entrega/retirada), endereço, pagamento, obs, taxas

alter table pedidos add constraint pedidos_cliente_conforme_origem
  check (origem <> 'proprio' or cliente_id is not null);

create unique index uq_pedidos_origem on pedidos (loja_id, origem, origem_pedido_id)
  where origem_pedido_id is not null;

-- ITENS: o item do iFood pode não casar com um produto nosso
alter table pedido_itens alter column produto_id drop not null;
alter table pedido_itens add column opcoes jsonb;   -- complementos [{nome, quantidade, preco}]

-- TRIGGER: pedido de fora não vira transação de gateway nem "cliente da loja"
-- (transacoes.cliente_id e clientes_loja.cliente_id são not null).
create or replace function sincroniza_cliente_e_transacao_pedido()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
begin
  if new.origem <> 'proprio' or new.cliente_id is null then
    return new;
  end if;

  if new.status = 'aguardando_pagamento' then
    return new;
  end if;

  insert into transacoes (pedido_id, loja_id, cliente_id, valor, gateway, metodo, status)
  values (new.id, new.loja_id, new.cliente_id, new.valor_total, new.pagamento_gateway, new.pagamento_metodo, new.status)
  on conflict (pedido_id) do update
    set valor = excluded.valor,
        gateway = excluded.gateway,
        metodo = excluded.metodo,
        status = excluded.status,
        atualizado_em = now();

  insert into clientes_loja (loja_id, cliente_id, pedidos, total_gasto, primeiro_pedido_em, ultimo_pedido_em)
  values (new.loja_id, new.cliente_id, 1, new.valor_total, new.criado_em, new.criado_em)
  on conflict (loja_id, cliente_id) do update
    set pedidos = (
          select count(*) from pedidos
          where loja_id = new.loja_id and cliente_id = new.cliente_id and status <> 'aguardando_pagamento'
        ),
        total_gasto = (
          select coalesce(sum(valor_total), 0) from pedidos
          where loja_id = new.loja_id and cliente_id = new.cliente_id and status <> 'aguardando_pagamento'
        ),
        ultimo_pedido_em = greatest(clientes_loja.ultimo_pedido_em, new.criado_em),
        atualizado_em = now();

  return new;
end;
$function$;

-- VIEW do admin: colunas novas no fim (create or replace exige isso)
create or replace view vw_pedidos_admin
with (security_invoker = true) as
select id, cliente_id, status, valor_total, pagamento_gateway, pagamento_metodo,
       pagamento_referencia, criado_em, atualizado_em, loja_id, pronto_estimado_em,
       origem, origem_pedido_id, origem_codigo, cliente_nome_externo,
       cliente_celular_externo, origem_dados
from pedidos
where status <> 'aguardando_pagamento';

-- LOG DE EVENTOS do iFood: idempotência + depuração. Guarda o JSON do pedido
-- (tem dados do cliente): só o admin da loja lê.
create table ifood_eventos (
  id text primary key,                       -- id do evento no iFood
  loja_id uuid not null references lojas(id),
  pedido_origem_id text,
  codigo text not null,
  evento_json jsonb,
  pedido_json jsonb,
  processado_em timestamptz,
  erro text,
  recebido_em timestamptz not null default now()
);

create index idx_ifood_eventos_loja on ifood_eventos (loja_id, recebido_em desc);

alter table ifood_eventos enable row level security;
create policy "ifood_eventos: admin da loja le" on ifood_eventos
  for select using (is_admin_da_loja(loja_id));

-- RPC: registra um pedido do iFood (idempotente). Só service role.
-- p_itens: [{ "nome", "quantidade", "preco_unitario", "observacoes", "opcoes" }]
create or replace function ifood_registrar_pedido(
  p_loja_id uuid,
  p_origem_pedido_id text,
  p_codigo text,
  p_valor_total numeric,
  p_nome text,
  p_celular text,
  p_dados jsonb,
  p_itens jsonb,
  p_criado_em timestamptz default now(),
  p_status text default 'em_preparo'
)
returns uuid
language plpgsql
security definer
set search_path to 'public'
as $$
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
    insert into pedido_itens (pedido_id, produto_id, nome_produto_no_momento, quantidade, preco_no_momento, observacoes, opcoes)
    values (
      v_id, null, v_item->>'nome', greatest((v_item->>'quantidade')::int, 1),
      coalesce((v_item->>'preco_unitario')::numeric, 0), nullif(v_item->>'observacoes', ''),
      case when jsonb_typeof(v_item->'opcoes') = 'array' and jsonb_array_length(v_item->'opcoes') > 0 then v_item->'opcoes' end
    );
  end loop;

  return v_id;
end;
$$;

-- RPC: atualiza o status de um pedido do iFood vindo de evento. Nunca
-- "desfaz" um pedido já retirado/cancelado nem volta um pronto pra preparo.
create or replace function ifood_atualizar_status(p_loja_id uuid, p_origem_pedido_id text, p_status text)
returns boolean
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_atual text;
  v_id uuid;
begin
  if p_status not in ('em_preparo', 'finalizado', 'retirado', 'cancelado') then
    raise exception 'Status inválido: %', p_status;
  end if;

  select id, status into v_id, v_atual from pedidos
    where loja_id = p_loja_id and origem = 'ifood' and origem_pedido_id = p_origem_pedido_id;
  if v_id is null or v_atual in ('retirado', 'cancelado') or v_atual = p_status then
    return false;
  end if;
  if p_status = 'em_preparo' and v_atual <> 'recebido' then
    return false;
  end if;
  if p_status = 'finalizado' and v_atual = 'finalizado' then
    return false;
  end if;

  update pedidos set status = p_status, atualizado_em = now() where id = v_id;
  return true;
end;
$$;

revoke execute on function ifood_registrar_pedido(uuid, text, text, numeric, text, text, jsonb, jsonb, timestamptz, text) from public, anon, authenticated;
revoke execute on function ifood_atualizar_status(uuid, text, text) from public, anon, authenticated;
grant execute on function ifood_registrar_pedido(uuid, text, text, numeric, text, text, jsonb, jsonb, timestamptz, text) to service_role;
grant execute on function ifood_atualizar_status(uuid, text, text) to service_role;
-- COMPLEMENTOS DO CARDÁPIO (fase 3A). Só tabelas/colunas novas: nada existente
-- muda. Grupo de opções por produto (ex.: "Adicionais", "Escolha o molho")
-- com mínimo/máximo, e as opções de cada grupo com preço.

create table produto_grupos (
  id uuid primary key default gen_random_uuid(),
  produto_id uuid not null references produtos(id) on delete cascade,
  nome text not null,
  minimo int not null default 0 check (minimo >= 0),
  maximo int not null default 1 check (maximo >= 1),
  ordem int not null default 0,
  ifood_grupo_id text,
  criado_em timestamptz not null default now(),
  check (maximo >= minimo)
);

create index idx_produto_grupos_produto_id on produto_grupos (produto_id);

create table produto_opcoes (
  id uuid primary key default gen_random_uuid(),
  grupo_id uuid not null references produto_grupos(id) on delete cascade,
  nome text not null,
  preco numeric(10,2) not null default 0 check (preco >= 0),
  disponivel boolean not null default true,
  ordem int not null default 0,
  ifood_opcao_id text,
  imagem_url text,
  criado_em timestamptz not null default now()
);

create index idx_produto_opcoes_grupo_id on produto_opcoes (grupo_id);

-- id do item no iFood, pra reimportar sem duplicar
alter table produtos add column ifood_item_id text;
create unique index uq_produtos_ifood on produtos (loja_id, ifood_item_id) where ifood_item_id is not null;

alter table produto_grupos enable row level security;
alter table produto_opcoes enable row level security;

-- leitura pública (mesmo padrão de produto_tamanhos); escrita só do admin da
-- loja dona do produto.
create policy "produto_grupos: leitura publica" on produto_grupos
  for select using (true);
create policy "produto_grupos: admin da loja insere" on produto_grupos
  for insert with check (is_admin_da_loja((select produtos.loja_id from produtos where produtos.id = produto_grupos.produto_id)));
create policy "produto_grupos: admin da loja atualiza" on produto_grupos
  for update using (is_admin_da_loja((select produtos.loja_id from produtos where produtos.id = produto_grupos.produto_id)))
  with check (is_admin_da_loja((select produtos.loja_id from produtos where produtos.id = produto_grupos.produto_id)));
create policy "produto_grupos: admin da loja remove" on produto_grupos
  for delete using (is_admin_da_loja((select produtos.loja_id from produtos where produtos.id = produto_grupos.produto_id)));

create policy "produto_opcoes: leitura publica" on produto_opcoes
  for select using (true);
create policy "produto_opcoes: admin da loja insere" on produto_opcoes
  for insert with check (is_admin_da_loja((
    select p.loja_id from produto_grupos g join produtos p on p.id = g.produto_id where g.id = produto_opcoes.grupo_id)));
create policy "produto_opcoes: admin da loja atualiza" on produto_opcoes
  for update using (is_admin_da_loja((
    select p.loja_id from produto_grupos g join produtos p on p.id = g.produto_id where g.id = produto_opcoes.grupo_id)))
  with check (is_admin_da_loja((
    select p.loja_id from produto_grupos g join produtos p on p.id = g.produto_id where g.id = produto_opcoes.grupo_id)));
create policy "produto_opcoes: admin da loja remove" on produto_opcoes
  for delete using (is_admin_da_loja((
    select p.loja_id from produto_grupos g join produtos p on p.id = g.produto_id where g.id = produto_opcoes.grupo_id)));
-- Uma loja do iFood só pode estar ligada a UMA loja do Trailler: com duas
-- conexões ao mesmo merchant, o polling entregaria os pedidos pra uma delas
-- de forma aleatória.
create unique index uq_loja_integracoes_merchant on loja_integracoes (provedor, merchant_id) where merchant_id is not null;

-- Fase 3B: criar_pedido aceita complementos por item, RETROCOMPATÍVEL:
-- item sem "opcoes" (e produto sem grupos) funciona exatamente como antes.
-- Item: { produto_id, tamanho_id?, quantidade, observacoes?, opcoes?: [{ opcao_id, quantidade? }] }
-- Tudo é validado e precificado AQUI (nunca confiar em preço vindo do client):
--  * a opção precisa estar disponível e pertencer a um grupo do MESMO produto;
--  * por grupo, a soma das quantidades escolhidas fica entre mínimo e máximo
--    (inclusive grupo obrigatório sem nenhuma escolha);
--  * preço unitário = (tamanho/produto, com promoção) + Σ(preço da opção × qtd).
--    A promoção incide só no preço base.
-- pedido_itens.opcoes guarda o snapshot [{nome, quantidade, preco}] (mesmo
-- formato do iFood), então tela de pedido, detalhe e comanda já o exibem.
create or replace function public.criar_pedido(p_loja_id uuid, p_itens jsonb, p_gateway text default 'pagbank'::text, p_metodo text default null::text)
 returns uuid
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_pedido_id uuid;
  v_total numeric(10,2) := 0;
  v_item jsonb;
  v_produto produtos%rowtype;
  v_tamanho produto_tamanhos%rowtype;
  v_preco numeric(10,2);
  v_tamanho_nome text;
  v_uuid_regex text := '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$';
  v_msg_item text := 'Um item do carrinho não existe mais. Remova-o e tente novamente.';
  v_msg_opcao text := 'Um complemento do carrinho não está mais disponível. Remova o item e tente novamente.';
  v_escolha jsonb;
  v_opcao produto_opcoes%rowtype;
  v_grupo produto_grupos%rowtype;
  v_qtd_opcao int;
  v_qtd_grupo int;
  v_extra numeric(10,2);
  v_snapshot jsonb;
  v_lista jsonb;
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

  if not loja_aberta_agora(p_loja_id) then
    raise exception 'A loja está fechada no momento e não está recebendo pedidos.';
  end if;

  insert into pedidos (cliente_id, status, valor_total, pagamento_gateway, pagamento_metodo, loja_id)
  values (auth.uid(), 'aguardando_pagamento', 0, p_gateway, p_metodo, p_loja_id)
  returning id into v_pedido_id;

  for v_item in select * from jsonb_array_elements(p_itens) loop
    if (v_item->>'produto_id') !~ v_uuid_regex then
      raise exception '%', v_msg_item;
    end if;

    -- a checagem "loja_id = p_loja_id" aqui é a defesa real contra um
    -- loja_id forjado vindo do client: um produto de outra loja simplesmente
    -- não é encontrado, cai no "não existe mais" abaixo.
    select * into v_produto from produtos
      where id = (v_item->>'produto_id')::uuid and ativo = true and disponivel_hoje = true and loja_id = p_loja_id;

    if v_produto.id is null then
      raise exception '%', v_msg_item;
    end if;

    v_tamanho_nome := null;
    if (v_item->>'tamanho_id') is not null then
      if (v_item->>'tamanho_id') !~ v_uuid_regex then
        raise exception '%', v_msg_item;
      end if;

      select * into v_tamanho from produto_tamanhos
        where id = (v_item->>'tamanho_id')::uuid and produto_id = v_produto.id;
      if v_tamanho.id is null then
        raise exception '%', v_msg_item;
      end if;
      v_preco := v_tamanho.preco;
      v_tamanho_nome := v_tamanho.nome;
    else
      v_preco := v_produto.preco;
    end if;

    -- promoção vigente (maior percentual) sobre o preço unitário BASE
    v_preco := round(
      v_preco * (1 - percentual_promocao(p_loja_id, v_produto.id, v_produto.categoria) / 100),
      2
    );

    -- complementos escolhidos
    v_extra := 0;
    v_snapshot := '[]'::jsonb;
    v_lista := case when jsonb_typeof(v_item->'opcoes') = 'array' then v_item->'opcoes' else '[]'::jsonb end;

    for v_escolha in select * from jsonb_array_elements(v_lista) loop
      if coalesce(v_escolha->>'opcao_id', '') !~ v_uuid_regex then
        raise exception '%', v_msg_opcao;
      end if;
      if coalesce(v_escolha->>'quantidade', '1') !~ '^[0-9]{1,3}$' or coalesce(v_escolha->>'quantidade', '1')::int < 1 then
        raise exception '%', v_msg_opcao;
      end if;
      v_qtd_opcao := coalesce(v_escolha->>'quantidade', '1')::int;

      select o.* into v_opcao
        from produto_opcoes o join produto_grupos g on g.id = o.grupo_id
        where o.id = (v_escolha->>'opcao_id')::uuid and g.produto_id = v_produto.id and o.disponivel = true;
      if v_opcao.id is null then
        raise exception '%', v_msg_opcao;
      end if;

      v_extra := v_extra + v_opcao.preco * v_qtd_opcao;
      v_snapshot := v_snapshot || jsonb_build_array(
        jsonb_build_object('nome', v_opcao.nome, 'quantidade', v_qtd_opcao, 'preco', v_opcao.preco)
      );
    end loop;

    -- mínimo/máximo de cada grupo do produto (grupo obrigatório sem escolha reprova)
    for v_grupo in select * from produto_grupos where produto_id = v_produto.id loop
      select coalesce(sum(coalesce(e->>'quantidade', '1')::int), 0) into v_qtd_grupo
        from jsonb_array_elements(v_lista) e
        where (e->>'opcao_id')::uuid in (select id from produto_opcoes where grupo_id = v_grupo.id);

      if v_qtd_grupo < v_grupo.minimo or v_qtd_grupo > v_grupo.maximo then
        raise exception 'Escolha os complementos de "%" (de % a %).', v_grupo.nome, v_grupo.minimo, v_grupo.maximo;
      end if;
    end loop;

    v_preco := v_preco + v_extra;

    insert into pedido_itens (pedido_id, produto_id, nome_produto_no_momento, tamanho_nome, quantidade, preco_no_momento, observacoes, opcoes)
    values (
      v_pedido_id, v_produto.id, v_produto.nome, v_tamanho_nome,
      (v_item->>'quantidade')::int, v_preco, v_item->>'observacoes',
      case when jsonb_array_length(v_snapshot) > 0 then v_snapshot end
    );

    v_total := v_total + v_preco * (v_item->>'quantidade')::int;
  end loop;

  update pedidos set valor_total = v_total where id = v_pedido_id;

  return v_pedido_id;
end;
$function$;
-- Fase 3D: produto importado do iFood entra como RASCUNHO (rascunho = true,
-- ativo = false): aparece no painel do lojista pra revisar e publicar, mas
-- não no cardápio do cliente. Precisa de flag própria porque `ativo = false`
-- já significa "removido" (soft delete) e some do painel.
-- Aditiva: produtos existentes ficam com rascunho = false.
alter table produtos add column rascunho boolean not null default false;
-- Fase 4C: cancelamento negociado (handshake) do iFood. Quando o cliente pede
-- pra cancelar, o iFood abre uma "disputa" que a loja precisa aceitar ou recusar
-- até `expira_em`; se ninguém responde vale `acao_timeout` (em geral aceita).
-- Só tabela/funções novas: nada existente muda.

create table ifood_disputas (
  id text primary key,                          -- disputeId do iFood
  loja_id uuid not null references lojas(id),
  pedido_id uuid references pedidos(id) on delete set null,
  pedido_origem_id text not null,               -- id do pedido no iFood
  acao text,                                    -- ex.: CANCELLATION
  tipo text,                                    -- handshakeType
  mensagem text,                                -- motivo dito pelo cliente
  expira_em timestamptz,
  acao_timeout text,                            -- o que o iFood faz se ninguém responder
  alternativas jsonb,
  status text not null default 'pendente'
    check (status in ('pendente', 'aceita', 'recusada', 'expirada', 'encerrada')),
  motivo_recusa text,
  respondido_em timestamptz,
  criado_em timestamptz not null default now()
);

create index idx_ifood_disputas_loja_status on ifood_disputas (loja_id, status);
create index idx_ifood_disputas_pedido on ifood_disputas (pedido_id);

alter table ifood_disputas enable row level security;

-- leitura só pro admin da loja; escrita só via service role (funções abaixo e
-- rota de API depois de conferir is_admin_da_loja).
create policy "ifood_disputas: admin da loja le" on ifood_disputas
  for select using (is_admin_da_loja(loja_id));

-- alerta em tempo real no painel (mesmo padrão de `pedidos`)
alter publication supabase_realtime add table ifood_disputas;

-- Registra uma disputa pendente (idempotente: o iFood repete evento não confirmado).
create or replace function ifood_registrar_disputa(
  p_loja_id uuid,
  p_disputa_id text,
  p_pedido_origem_id text,
  p_acao text,
  p_tipo text,
  p_mensagem text,
  p_expira_em timestamptz,
  p_acao_timeout text,
  p_alternativas jsonb
)
returns text
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_pedido_id uuid;
begin
  select id into v_pedido_id from pedidos
    where loja_id = p_loja_id and origem = 'ifood' and origem_pedido_id = p_pedido_origem_id;

  insert into ifood_disputas (id, loja_id, pedido_id, pedido_origem_id, acao, tipo, mensagem, expira_em, acao_timeout, alternativas)
  values (p_disputa_id, p_loja_id, v_pedido_id, p_pedido_origem_id, p_acao, p_tipo, p_mensagem, p_expira_em, p_acao_timeout, p_alternativas)
  on conflict (id) do nothing;

  return p_disputa_id;
end;
$$;

-- Fecha uma disputa (resposta nossa ou evento de fechamento do iFood). Só sai de
-- "pendente": nunca reabre nem sobrescreve uma disputa já resolvida.
create or replace function ifood_fechar_disputa(p_loja_id uuid, p_disputa_id text, p_status text, p_motivo_recusa text default null)
returns boolean
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_linhas int;
begin
  if p_status not in ('aceita', 'recusada', 'expirada', 'encerrada') then
    raise exception 'Status inválido: %', p_status;
  end if;

  update ifood_disputas
    set status = p_status,
        motivo_recusa = coalesce(p_motivo_recusa, motivo_recusa),
        respondido_em = now()
    where id = p_disputa_id and loja_id = p_loja_id and status = 'pendente';
  get diagnostics v_linhas = row_count;
  return v_linhas > 0;
end;
$$;

revoke execute on function ifood_registrar_disputa(uuid, text, text, text, text, text, timestamptz, text, jsonb) from public, anon, authenticated;
revoke execute on function ifood_fechar_disputa(uuid, text, text, text) from public, anon, authenticated;
grant execute on function ifood_registrar_disputa(uuid, text, text, text, text, text, timestamptz, text, jsonb) to service_role;
grant execute on function ifood_fechar_disputa(uuid, text, text, text) to service_role;
-- Fase 4B: fechar/abrir a loja no iFood conforme a loja está aberta/fechada no
-- Trailler. Opcional por loja e DESLIGADO por padrão (o lojista liga em
-- Gestão > Integrações). Só colunas novas: nada existente muda.
alter table loja_integracoes
  add column sincronizar_aberto boolean not null default false,
  -- pausa ("interruption") que o Trailler criou no iFood e ainda está valendo
  add column interrupcao_id text,
  add column interrupcao_ate timestamptz;

-- Dados da loja / horário (ver migrations-aplicadas/2026-09-30_loja_dados_horario.sql)
alter table loja_config
  add column telefone text,
  add column endereco_cep text,
  add column endereco_logradouro text,
  add column endereco_numero text,
  add column endereco_complemento text,
  add column endereco_bairro text,
  add column endereco_cidade text,
  add column endereco_uf text check (endereco_uf is null or endereco_uf ~ '^[A-Z]{2}$'),
  add column endereco_referencia text,
  add column horario_funcionamento jsonb,
  add column abertura_automatica boolean not null default false;

-- Loja aberta agora no servidor (ver migrations-aplicadas/2026-09-30_criar_pedido_exige_loja_aberta.sql)
create or replace function horario_aberto(p_horario jsonb, p_uf text, p_agora timestamptz default now())
returns boolean
language plpgsql
stable
set search_path to 'public'
as $$
declare
  v_tz text;
  v_local timestamp;
  v_dia int;
  v_min int;
  v_h jsonb;
  e jsonb;
  v_abre int;
  v_fecha int;
  v_hora_re text := '^([01][0-9]|2[0-3]):[0-5][0-9]$';
begin
  v_tz := case upper(coalesce(p_uf, ''))
    when 'AC' then 'America/Rio_Branco'
    when 'AM' then 'America/Manaus'
    when 'RO' then 'America/Porto_Velho'
    when 'RR' then 'America/Boa_Vista'
    when 'MT' then 'America/Cuiaba'
    when 'MS' then 'America/Campo_Grande'
    else 'America/Sao_Paulo'
  end;
  v_local := p_agora at time zone v_tz;
  v_dia := extract(dow from v_local)::int;
  v_min := extract(hour from v_local)::int * 60 + extract(minute from v_local)::int;

  -- sem horário salvo o app assume o padrão (segunda a sábado, 18:00-23:00)
  if p_horario is null or jsonb_typeof(p_horario) <> 'array' then
    v_h := '[{"dia":1,"ativo":true,"abre":"18:00","fecha":"23:00"},{"dia":2,"ativo":true,"abre":"18:00","fecha":"23:00"},{"dia":3,"ativo":true,"abre":"18:00","fecha":"23:00"},{"dia":4,"ativo":true,"abre":"18:00","fecha":"23:00"},{"dia":5,"ativo":true,"abre":"18:00","fecha":"23:00"},{"dia":6,"ativo":true,"abre":"18:00","fecha":"23:00"}]'::jsonb;
  else
    v_h := p_horario;
  end if;

  for e in select x from jsonb_array_elements(v_h) x loop
    if jsonb_typeof(e) = 'object'
       and coalesce(e->>'dia', '') ~ '^[0-6]$'
       and (e->>'ativo') = 'true'
       and coalesce(e->>'abre', '') ~ v_hora_re
       and coalesce(e->>'fecha', '') ~ v_hora_re then
      v_abre := split_part(e->>'abre', ':', 1)::int * 60 + split_part(e->>'abre', ':', 2)::int;
      v_fecha := split_part(e->>'fecha', ':', 1)::int * 60 + split_part(e->>'fecha', ':', 2)::int;
      if (e->>'dia')::int = v_dia then
        if v_fecha > v_abre then
          if v_min >= v_abre and v_min < v_fecha then return true; end if;
        elsif v_min >= v_abre then
          return true;
        end if;
      end if;
      -- expediente de ontem que vira a noite
      if (e->>'dia')::int = (v_dia + 6) % 7 and v_fecha <= v_abre and v_min < v_fecha then
        return true;
      end if;
    end if;
  end loop;
  return false;
end;
$$;

create or replace function loja_aberta_agora(p_loja_id uuid)
returns boolean
language plpgsql
stable
security definer
set search_path to 'public'
as $$
declare
  c loja_config%rowtype;
begin
  select * into c from loja_config where loja_id = p_loja_id;
  if not found then return true; end if;
  if not c.aberto then return false; end if;
  if not c.abertura_automatica then return true; end if;
  return horario_aberto(c.horario_funcionamento, c.endereco_uf, now());
end;
$$;

revoke all on function loja_aberta_agora(uuid) from public;
grant execute on function loja_aberta_agora(uuid) to authenticated, service_role;

-- Clientes de integrações (ver migrations-aplicadas/2026-09-30_clientes_externos.sql)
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

revoke all on function clientes_externos(uuid) from public;
grant execute on function clientes_externos(uuid) to authenticated, service_role;

-- E-mail dos clientes numa consulta (ver migrations-aplicadas/2026-09-30_clientes_emails.sql)
create or replace function clientes_emails(p_loja_id uuid)
returns table (cliente_id uuid, email text)
language sql
stable
security definer
set search_path to 'public'
as $$
  select c.cliente_id, u.email::text
  from clientes_loja c
  join auth.users u on u.id = c.cliente_id
  where c.loja_id = p_loja_id
    and is_admin_da_loja(p_loja_id);
$$;

revoke all on function clientes_emails(uuid) from public;
grant execute on function clientes_emails(uuid) to authenticated;

-- Entrega: base (ver migrations-aplicadas/2026-09-30_entrega_base.sql e docs/plano-entrega.md)
alter table loja_config
  add column entrega_ativa boolean not null default false,
  add column entrega_modo text not null default 'propria' check (entrega_modo in ('propria', 'parceira')),
  -- provedor da entrega parceira (ex.: 'loggi'); nulo na entrega própria
  add column entrega_parceira text,
  -- coordenadas da loja, geocodificadas do CEP do endereço ao salvar (ver src/lib/entrega)
  add column loja_lat double precision check (loja_lat is null or (loja_lat between -90 and 90)),
  add column loja_lng double precision check (loja_lng is null or (loja_lng between -180 and 180)),
  add column raio_max_km numeric(5,2) check (raio_max_km is null or raio_max_km > 0),
  -- [{ "ate_km": 2, "taxa": 5 }, { "ate_km": 5, "taxa": 9 }]: vale a primeira faixa cujo ate_km >= distância
  add column faixas_entrega jsonb,
  add column pedido_minimo_entrega numeric(10,2) not null default 0 check (pedido_minimo_entrega >= 0),
  -- minutos somados à previsão de pronto quando o pedido é de entrega
  add column entrega_acrescimo_min int not null default 20 check (entrega_acrescimo_min >= 0);

-- área de entrega desenhada no mapa (polígono), além das faixas por distância (2027-01-35_zonas_entrega.sql)
-- [{ "nome": "Vila Godinho", "pontos": [[lat,lng], ...], "taxa": 8.99, "pedido_minimo": 30, "tempo_estimado_min": 45, "ativa": true }]
alter table loja_config add column zonas_entrega jsonb not null default '[]'::jsonb;

-- Dados da entrega no pedido. status do pedido NÃO muda (em_preparo -> finalizado = pronto pra despachar);
-- o andamento da entrega fica em entrega_status.
alter table pedidos
  add column tipo_entrega text not null default 'retirada' check (tipo_entrega in ('retirada', 'entrega')),
  add column endereco_entrega jsonb,
  add column distancia_km numeric(6,2),
  -- já somada em valor_total (o gateway cobra valor_total)
  add column taxa_entrega numeric(10,2) not null default 0 check (taxa_entrega >= 0),
  add column entrega_status text check (entrega_status in ('aguardando_despacho', 'a_caminho', 'entregue')),
  -- entrega parceira: provedor, id da corrida, link de rastreio, entregador...
  add column entrega_dados jsonb,
  add constraint pedidos_entrega_conforme check (
    (tipo_entrega = 'retirada' and endereco_entrega is null and entrega_status is null and taxa_entrega = 0)
    or (tipo_entrega = 'entrega' and endereco_entrega is not null and entrega_status is not null)
  );

-- Endereços salvos do cliente (só o dono lê e mexe).
create table enderecos_cliente (
  id uuid primary key default gen_random_uuid(),
  cliente_id uuid not null references perfis(id) on delete cascade,
  apelido text,
  cep text not null,
  logradouro text not null,
  numero text not null,
  complemento text,
  bairro text not null,
  cidade text not null,
  uf text not null check (uf ~ '^[A-Z]{2}$'),
  referencia text,
  criado_em timestamptz not null default now()
);

create index idx_enderecos_cliente on enderecos_cliente (cliente_id);

alter table enderecos_cliente enable row level security;

create policy "enderecos_cliente: dono gerencia" on enderecos_cliente
  for all using (cliente_id = auth.uid()) with check (cliente_id = auth.uid());

-- Entrega: pedido (ver migrations-aplicadas/2026-09-30_entrega_pedido.sql). Esta é a versão ATUAL de criar_pedido/confirmar_pagamento_pedido/atualizar_status_pedido.
create or replace function _criar_pedido_core(
  p_cliente_id uuid, p_loja_id uuid, p_itens jsonb, p_gateway text, p_metodo text,
  p_entrega jsonb default null, p_taxa numeric default 0, p_distancia numeric default null
)
returns uuid
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_pedido_id uuid;
  v_total numeric(10,2) := 0;
  v_item jsonb;
  v_produto produtos%rowtype;
  v_tamanho produto_tamanhos%rowtype;
  v_preco numeric(10,2);
  v_preco_base numeric(10,2);
  v_tamanho_nome text;
  v_uuid_regex text := '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$';
  v_msg_item text := 'Um item do carrinho não existe mais. Remova-o e tente novamente.';
  v_msg_opcao text := 'Um complemento do carrinho não está mais disponível. Remova o item e tente novamente.';
  v_escolha jsonb;
  v_opcao produto_opcoes%rowtype;
  v_grupo produto_grupos%rowtype;
  v_qtd_opcao int;
  v_qtd_grupo int;
  v_extra numeric(10,2);
  v_snapshot jsonb;
  v_lista jsonb;
  v_minimo numeric(10,2);
  v_entrega_ativa boolean;
begin
  if p_cliente_id is null then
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

  if not loja_aberta_agora(p_loja_id) then
    raise exception 'A loja está fechada no momento e não está recebendo pedidos.';
  end if;

  if p_entrega is not null then
    select entrega_ativa, pedido_minimo_entrega into v_entrega_ativa, v_minimo from loja_config where loja_id = p_loja_id;
    if not coalesce(v_entrega_ativa, false) then
      raise exception 'Esta loja não faz entrega no momento.';
    end if;
    if coalesce(p_taxa, 0) < 0 then
      raise exception 'Taxa de entrega inválida.';
    end if;
  end if;

  insert into pedidos (cliente_id, status, valor_total, pagamento_gateway, pagamento_metodo, loja_id,
                       tipo_entrega, endereco_entrega, distancia_km, taxa_entrega, entrega_status)
  values (p_cliente_id, 'aguardando_pagamento', 0, p_gateway, p_metodo, p_loja_id,
          case when p_entrega is null then 'retirada' else 'entrega' end, p_entrega, p_distancia, coalesce(p_taxa, 0),
          case when p_entrega is null then null else 'aguardando_despacho' end)
  returning id into v_pedido_id;

  for v_item in select * from jsonb_array_elements(p_itens) loop
    if (v_item->>'produto_id') !~ v_uuid_regex then
      raise exception '%', v_msg_item;
    end if;

    select * into v_produto from produtos
      where id = (v_item->>'produto_id')::uuid and ativo = true and disponivel_hoje = true and loja_id = p_loja_id;

    if v_produto.id is null then
      raise exception '%', v_msg_item;
    end if;

    v_tamanho_nome := null;
    if (v_item->>'tamanho_id') is not null then
      if (v_item->>'tamanho_id') !~ v_uuid_regex then
        raise exception '%', v_msg_item;
      end if;

      select * into v_tamanho from produto_tamanhos
        where id = (v_item->>'tamanho_id')::uuid and produto_id = v_produto.id;
      if v_tamanho.id is null then
        raise exception '%', v_msg_item;
      end if;
      v_preco := v_tamanho.preco;
      v_tamanho_nome := v_tamanho.nome;
    else
      v_preco := v_produto.preco;
    end if;

    v_preco_base := v_preco;
    v_preco := round(
      v_preco * (1 - percentual_promocao(p_loja_id, v_produto.id, v_produto.categoria) / 100),
      2
    );

    v_extra := 0;
    v_snapshot := '[]'::jsonb;
    v_lista := case when jsonb_typeof(v_item->'opcoes') = 'array' then v_item->'opcoes' else '[]'::jsonb end;

    for v_escolha in select * from jsonb_array_elements(v_lista) loop
      if coalesce(v_escolha->>'opcao_id', '') !~ v_uuid_regex then
        raise exception '%', v_msg_opcao;
      end if;
      if coalesce(v_escolha->>'quantidade', '1') !~ '^[0-9]{1,3}$' or coalesce(v_escolha->>'quantidade', '1')::int < 1 then
        raise exception '%', v_msg_opcao;
      end if;
      v_qtd_opcao := coalesce(v_escolha->>'quantidade', '1')::int;

      select o.* into v_opcao
        from produto_opcoes o join produto_grupos g on g.id = o.grupo_id
        where o.id = (v_escolha->>'opcao_id')::uuid and g.produto_id = v_produto.id and o.disponivel = true;
      if v_opcao.id is null then
        raise exception '%', v_msg_opcao;
      end if;

      v_extra := v_extra + v_opcao.preco * v_qtd_opcao;
      v_snapshot := v_snapshot || jsonb_build_array(
        jsonb_build_object('nome', v_opcao.nome, 'quantidade', v_qtd_opcao, 'preco', v_opcao.preco)
      );
    end loop;

    for v_grupo in select * from produto_grupos where produto_id = v_produto.id loop
      select coalesce(sum(coalesce(e->>'quantidade', '1')::int), 0) into v_qtd_grupo
        from jsonb_array_elements(v_lista) e
        where (e->>'opcao_id')::uuid in (select id from produto_opcoes where grupo_id = v_grupo.id);

      if v_qtd_grupo < v_grupo.minimo or v_qtd_grupo > v_grupo.maximo then
        raise exception 'Escolha os complementos de "%" (de % a %).', v_grupo.nome, v_grupo.minimo, v_grupo.maximo;
      end if;
    end loop;

    v_preco := v_preco + v_extra;
    v_preco_base := v_preco_base + v_extra; -- preço sem promoção (promoção só vale no preço base)

    insert into pedido_itens (pedido_id, produto_id, nome_produto_no_momento, tamanho_nome, quantidade, preco_no_momento, preco_original, observacoes, opcoes)
    values (
      v_pedido_id, v_produto.id, v_produto.nome, v_tamanho_nome,
      (v_item->>'quantidade')::int, v_preco, v_preco_base, v_item->>'observacoes',
      case when jsonb_array_length(v_snapshot) > 0 then v_snapshot end
    );

    v_total := v_total + v_preco * (v_item->>'quantidade')::int;
  end loop;

  -- pedido mínimo da entrega vale sobre os ITENS (sem a taxa)
  if p_entrega is not null and v_total < coalesce(v_minimo, 0) then
    raise exception 'O pedido mínimo para entrega é R$ %.', to_char(v_minimo, 'FM999990D00');
  end if;

  update pedidos set valor_total = v_total + coalesce(p_taxa, 0) where id = v_pedido_id;

  return v_pedido_id;
end;
$function$;

revoke all on function _criar_pedido_core(uuid, uuid, jsonb, text, text, jsonb, numeric, numeric) from public;
grant execute on function _criar_pedido_core(uuid, uuid, jsonb, text, text, jsonb, numeric, numeric) to service_role;

-- Retirada (fluxo de sempre): mesma assinatura e mesmo comportamento de antes.
create or replace function criar_pedido(p_loja_id uuid, p_itens jsonb, p_gateway text default 'pagbank', p_metodo text default null)
returns uuid
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  return _criar_pedido_core(auth.uid(), p_loja_id, p_itens, p_gateway, p_metodo);
end;
$$;

-- Entrega: SÓ o servidor Next chama (service_role), depois de autenticar o usuário, geocodificar o endereço
-- e calcular a taxa. Nunca liberar pra authenticated: a taxa e a distância vêm do servidor, não do cliente.
create or replace function criar_pedido_entrega(
  p_cliente_id uuid, p_loja_id uuid, p_itens jsonb, p_gateway text, p_metodo text,
  p_entrega jsonb, p_taxa numeric, p_distancia numeric
)
returns uuid
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  if p_entrega is null then
    raise exception 'Endereço de entrega ausente.';
  end if;
  return _criar_pedido_core(p_cliente_id, p_loja_id, p_itens, p_gateway, p_metodo, p_entrega, p_taxa, p_distancia);
end;
$$;

revoke all on function criar_pedido_entrega(uuid, uuid, jsonb, text, text, jsonb, numeric, numeric) from public;
grant execute on function criar_pedido_entrega(uuid, uuid, jsonb, text, text, jsonb, numeric, numeric) to service_role;

-- Previsão de "pronto" do pedido de entrega soma o tempo extra da loja.
create or replace function confirmar_pagamento_pedido(p_id uuid, p_referencia text)
returns void
language plpgsql
security definer
set search_path to 'public'
as $$
begin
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
$$;

create or replace function atualizar_status_pedido(p_id uuid, p_novo_status text)
returns void
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_loja_id uuid;
  v_tempo_preparo int;
  v_acrescimo int;
begin
  select loja_id into v_loja_id from pedidos where id = p_id;
  if v_loja_id is null then
    raise exception 'Pedido não encontrado';
  end if;

  if not is_admin_da_loja(v_loja_id) then
    raise exception 'Apenas o admin da loja pode alterar o status do pedido';
  end if;
  if p_novo_status not in ('em_preparo','finalizado','retirado','cancelado') then
    raise exception 'Status inválido: %', p_novo_status;
  end if;

  if p_novo_status = 'em_preparo' then
    select tempo_preparo_minutos into v_tempo_preparo from loja_config where loja_id = v_loja_id;
    select case when tipo_entrega = 'entrega' then coalesce((select entrega_acrescimo_min from loja_config where loja_id = v_loja_id), 0) else 0 end
      into v_acrescimo from pedidos where id = p_id;
    update pedidos
    set status = p_novo_status,
        pronto_estimado_em = now() + make_interval(mins => coalesce(v_tempo_preparo, 20) + coalesce(v_acrescimo, 0)),
        atualizado_em = now()
    where id = p_id;
  else
    update pedidos set status = p_novo_status, atualizado_em = now() where id = p_id;
  end if;
end;
$$;

-- ATENÇÃO (aprendido testando): no Supabase, função nova em public nasce com execute para anon e
-- authenticated (privilégio padrão). "revoke ... from public" NÃO basta. Sem isto, qualquer cliente logado
-- poderia chamar criar_pedido_entrega e forjar taxa/distância. Aplicado como migration separada
-- (entrega_revoga_permissoes). Toda RPC "só service_role" precisa revogar de anon e authenticated.
revoke all on function _criar_pedido_core(uuid, uuid, jsonb, text, text, jsonb, numeric, numeric) from anon, authenticated;
revoke all on function criar_pedido_entrega(uuid, uuid, jsonb, text, text, jsonb, numeric, numeric) from anon, authenticated;
-- e a mesma arrumação nas funções de clientes (já devolviam vazio pra anon; só por higiene)
revoke all on function clientes_emails(uuid) from anon;
revoke all on function clientes_externos(uuid) from anon;

-- Entrega: operação (ver migrations-aplicadas/2026-09-30_entrega_operacao.sql)
create or replace view vw_pedidos_admin with (security_invoker = true) as
  select id,
         cliente_id,
         status,
         valor_total,
         pagamento_gateway,
         pagamento_metodo,
         pagamento_referencia,
         criado_em,
         atualizado_em,
         loja_id,
         pronto_estimado_em,
         origem,
         origem_pedido_id,
         origem_codigo,
         cliente_nome_externo,
         cliente_celular_externo,
         origem_dados,
         tipo_entrega,
         endereco_entrega,
         distancia_km,
         taxa_entrega,
         entrega_status,
         entrega_dados
    from pedidos
   where status <> 'aguardando_pagamento';

-- Andamento da entrega própria (o admin da loja). Regras:
--   a_caminho: o pedido já saiu da cozinha -> status vira 'finalizado' (pronto) e entrega_status 'a_caminho'.
--   entregue: só depois de 'a_caminho' -> status 'retirado' (fim do pedido, como a retirada) e 'entregue'.
-- Só pedido de entrega, e só por admin da loja; pedido cancelado/finalizado não muda.
create or replace function atualizar_entrega_pedido(p_id uuid, p_entrega_status text)
returns void
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_loja uuid;
  v_tipo text;
  v_status text;
  v_entrega text;
begin
  select loja_id, tipo_entrega, status, entrega_status into v_loja, v_tipo, v_status, v_entrega from pedidos where id = p_id;
  if v_loja is null then
    raise exception 'Pedido não encontrado';
  end if;
  if not is_admin_da_loja(v_loja) then
    raise exception 'Apenas o admin da loja pode alterar a entrega do pedido';
  end if;
  if v_tipo <> 'entrega' then
    raise exception 'Este pedido não é de entrega.';
  end if;

  if p_entrega_status = 'a_caminho' then
    if v_status not in ('em_preparo', 'recebido', 'finalizado') or v_entrega <> 'aguardando_despacho' then
      raise exception 'Este pedido não pode sair para entrega agora.';
    end if;
    update pedidos set status = 'finalizado', entrega_status = 'a_caminho', atualizado_em = now() where id = p_id;
  elsif p_entrega_status = 'entregue' then
    if v_status <> 'finalizado' or v_entrega <> 'a_caminho' then
      raise exception 'O pedido precisa estar a caminho para ser marcado como entregue.';
    end if;
    update pedidos set status = 'retirado', entrega_status = 'entregue', atualizado_em = now() where id = p_id;
  else
    raise exception 'Andamento de entrega inválido: %', p_entrega_status;
  end if;
end;
$$;

-- Toda função nova nasce liberada pra anon/authenticated no Supabase. Esta é de admin logado:
-- authenticated pode (ela mesma checa is_admin_da_loja); anon não.
revoke all on function atualizar_entrega_pedido(uuid, text) from anon;

-- CAMPANHA_ENVIOS (migration 2026-10-01_campanha_envios): quem já recebeu cada campanha.
create table campanha_envios (
  id uuid primary key default gen_random_uuid(),
  loja_id uuid not null references lojas(id),
  campanha_id uuid not null references campanhas(id) on delete cascade,
  cliente_id uuid not null references perfis(id),
  canal text not null check (canal in ('whatsapp','push')),
  enviado_em timestamptz not null default now(),
  unique (campanha_id, cliente_id, canal)
);

create index idx_campanha_envios_campanha on campanha_envios (campanha_id);

alter table campanha_envios enable row level security;

create policy "campanha_envios: admin da loja le" on campanha_envios
  for select using (is_admin_da_loja(loja_id));
create policy "campanha_envios: admin da loja registra" on campanha_envios
  for insert with check (is_admin_da_loja(loja_id));

-- Saúde do sistema (2026-10-04): falhas de cobrança, webhook de pagamento e polling do iFood.
-- Escrita só service_role; leitura super-admin ou admin da loja.
create table eventos_saude (
  id uuid primary key default gen_random_uuid(),
  loja_id uuid references lojas(id) on delete cascade,
  tipo text not null check (tipo in ('cobranca','webhook_pagamento','ifood_polling')),
  mensagem text not null,
  detalhe jsonb,
  criado_em timestamptz not null default now()
);
create index idx_eventos_saude_criado on eventos_saude (criado_em desc);
create index idx_eventos_saude_loja_tipo on eventos_saude (loja_id, tipo, criado_em desc);
alter table eventos_saude enable row level security;
create policy "eventos_saude: super admin ou admin da loja le" on eventos_saude
  for select using (is_super_admin() or (loja_id is not null and is_admin_da_loja(loja_id)));

-- ================================================================
-- ASSISTENTE DE IA (migration 2026-12-15_assistente)
-- ================================================================
-- Assistente de IA do lojista: uso por loja (teto diário e custo) e uso único do botão Confirmar.
-- As duas tabelas são só do servidor (service role): RLS ligada e sem policy.
create table agente_uso (
  id bigint generated always as identity primary key,
  loja_id uuid not null references lojas(id) on delete cascade,
  user_id uuid not null,
  tipo text not null check (tipo in ('mensagem', 'audio')),
  tokens_entrada integer not null default 0,
  tokens_saida integer not null default 0,
  criado_em timestamptz not null default now()
);
create index idx_agente_uso_loja_dia on agente_uso (loja_id, tipo, criado_em);
alter table agente_uso enable row level security;
revoke all on agente_uso from anon, authenticated;

create table agente_confirmacoes (
  id uuid primary key,
  loja_id uuid not null references lojas(id) on delete cascade,
  user_id uuid not null,
  criado_em timestamptz not null default now()
);
create index idx_agente_confirmacoes_loja on agente_confirmacoes (loja_id);
alter table agente_confirmacoes enable row level security;
revoke all on agente_confirmacoes from anon, authenticated;

-- ===== 2026-12-15: rastreio ao vivo da entrega própria =====
-- Rastreio ao vivo da entrega própria: guarda só a ÚLTIMA posição do entregador, só enquanto o pedido está "a_caminho".

create table public.entrega_rastreio (
  pedido_id uuid primary key references public.pedidos(id) on delete cascade,
  lat double precision not null check (lat between -90 and 90),
  lng double precision not null check (lng between -180 and 180),
  atualizado_em timestamptz not null default now()
);

alter table public.entrega_rastreio enable row level security;
revoke all on public.entrega_rastreio from anon, authenticated;
grant select on public.entrega_rastreio to authenticated;

create policy "entrega_rastreio: dono do pedido ou admin da loja le"
  on public.entrega_rastreio for select to authenticated
  using (exists (
    select 1 from public.pedidos p
    where p.id = pedido_id
      and p.entrega_status = 'a_caminho'
      and (p.cliente_id = (select auth.uid()) or public.is_admin_da_loja(p.loja_id))
  ));

-- Única porta de escrita (chamada pela rota do link do entregador). O "for share" serializa com o
-- update que marca Entregue: posição atrasada não recria a linha depois da limpeza.
create function public.registrar_posicao_entrega(p_pedido uuid, p_lat double precision, p_lng double precision)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
  perform 1 from pedidos
    where id = p_pedido and tipo_entrega = 'entrega' and status = 'finalizado' and entrega_status = 'a_caminho'
    for share;
  if not found then
    return false;
  end if;
  insert into entrega_rastreio (pedido_id, lat, lng, atualizado_em) values (p_pedido, p_lat, p_lng, now())
  on conflict (pedido_id) do update set lat = excluded.lat, lng = excluded.lng, atualizado_em = now();
  return true;
end;
$$;

revoke all on function public.registrar_posicao_entrega(uuid, double precision, double precision) from public, anon, authenticated;
grant execute on function public.registrar_posicao_entrega(uuid, double precision, double precision) to service_role;

create function public._apagar_rastreio_entrega()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.entrega_status is distinct from 'a_caminho' or new.status <> 'finalizado' then
    delete from entrega_rastreio where pedido_id = new.id;
  end if;
  return null;
end;
$$;

revoke all on function public._apagar_rastreio_entrega() from public, anon, authenticated;

create trigger pedidos_apagar_rastreio
  after update of status, entrega_status on public.pedidos
  for each row
  when (old.entrega_status = 'a_caminho')
  execute function public._apagar_rastreio_entrega();

-- "Me avise sobre este pedido": inscrição de push para avisos de entrega, separada das promoções.
alter table public.push_subscriptions add column avisos_pedido boolean not null default false;

-- ===== 99Food (migration 2026-12-17_99food.sql) =====
-- Integração 99Food: origem nova em pedidos, provedor novo nas integrações, registro dos webhooks
-- e as duas RPCs (só service_role) que gravam pedido e status vindos de lá.
-- APLICAR antes de publicar o código. Só acrescenta; não mexe nas funções do iFood.

do $$
declare c record;
begin
  for c in
    select conrelid::regclass as tabela, conname from pg_constraint
    where contype = 'c' and (
      (conrelid = 'public.pedidos'::regclass and pg_get_constraintdef(oid) ilike '%origem%ifood%' and conname like '%origem_check%')
      or (conrelid in ('public.loja_integracoes'::regclass, 'public.loja_integracoes_secretas'::regclass) and pg_get_constraintdef(oid) ilike '%provedor%')
    )
  loop
    execute format('alter table %s drop constraint %I', c.tabela, c.conname);
  end loop;
end $$;

alter table public.pedidos add constraint pedidos_origem_check check (origem in ('proprio', 'ifood', '99food', 'keeta'));
alter table public.loja_integracoes add constraint loja_integracoes_provedor_check check (provedor in ('ifood', '99food'));
alter table public.loja_integracoes_secretas add constraint loja_integracoes_secretas_provedor_check check (provedor in ('ifood', '99food'));

create table if not exists public.food99_eventos (
  id uuid primary key default gen_random_uuid(),
  hash text not null unique,
  loja_id uuid references public.lojas(id),
  tipo text,
  corpo text not null,
  recebido_em timestamptz not null default now(),
  processado_em timestamptz
);
alter table public.food99_eventos enable row level security;
revoke all on public.food99_eventos from anon, authenticated;

create or replace function public.food99_registrar_pedido(p_loja_id uuid, p_pedido jsonb, p_status text)
returns uuid
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_id uuid;
  v_tempo int;
  v_item jsonb;
  v_origem_id text := p_pedido->>'origem_pedido_id';
begin
  if p_status not in ('recebido', 'em_preparo') then
    raise exception 'Status inválido: %', p_status;
  end if;
  if coalesce(v_origem_id, '') = '' then
    raise exception 'Pedido sem id de origem';
  end if;

  select tempo_preparo_minutos into v_tempo from loja_config where loja_id = p_loja_id;

  insert into pedidos (
    loja_id, cliente_id, status, valor_total, pagamento_gateway, origem,
    origem_pedido_id, origem_codigo, cliente_nome_externo, cliente_celular_externo,
    origem_dados, pronto_estimado_em, criado_em
  ) values (
    p_loja_id, null, p_status, coalesce((p_pedido->>'valor_total')::numeric, 0), '99food', '99food',
    v_origem_id, p_pedido->>'codigo', p_pedido->>'nome', p_pedido->>'celular',
    p_pedido->'dados',
    case when p_status = 'em_preparo' then now() + make_interval(mins => coalesce(v_tempo, 20)) end,
    coalesce((p_pedido->>'criado_em')::timestamptz, now())
  )
  on conflict (loja_id, origem, origem_pedido_id) where origem_pedido_id is not null do nothing
  returning id into v_id;

  if v_id is null then
    select id into v_id from pedidos
      where loja_id = p_loja_id and origem = '99food' and origem_pedido_id = v_origem_id;
    return v_id;
  end if;

  for v_item in select * from jsonb_array_elements(coalesce(p_pedido->'itens', '[]'::jsonb)) loop
    insert into pedido_itens (pedido_id, produto_id, nome_produto_no_momento, quantidade, preco_no_momento, observacoes, opcoes)
    values (
      v_id,
      (select id from produtos where loja_id = p_loja_id and id::text = lower(v_item->>'produto_id')),
      v_item->>'nome', greatest((v_item->>'quantidade')::int, 1),
      coalesce((v_item->>'preco_unitario')::numeric, 0), nullif(v_item->>'observacoes', ''),
      case when jsonb_typeof(v_item->'opcoes') = 'array' and jsonb_array_length(v_item->'opcoes') > 0 then v_item->'opcoes' end
    );
  end loop;

  return v_id;
end;
$$;

-- Status vindo de webhook. Não desfaz pedido encerrado nem volta um pronto pra preparo.
create or replace function public.food99_atualizar_status(p_loja_id uuid, p_origem_pedido_id text, p_status text, p_cancelamento jsonb default null)
returns boolean
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_atual text;
  v_id uuid;
  v_tempo int;
begin
  if p_status not in ('em_preparo', 'finalizado', 'retirado', 'cancelado') then
    raise exception 'Status inválido: %', p_status;
  end if;

  select id, status into v_id, v_atual from pedidos
    where loja_id = p_loja_id and origem = '99food' and origem_pedido_id = p_origem_pedido_id
    for update;
  if v_id is null then
    return false;
  end if;

  if p_cancelamento is not null and p_status = 'cancelado' then
    update pedidos set origem_dados = coalesce(origem_dados, '{}'::jsonb) || jsonb_build_object('cancelamento', coalesce(origem_dados->'cancelamento', '{}'::jsonb) || p_cancelamento) where id = v_id;
  end if;

  if v_atual in ('retirado', 'cancelado') or v_atual = p_status then
    return false;
  end if;
  if p_status = 'em_preparo' and v_atual <> 'recebido' then
    return false;
  end if;

  select tempo_preparo_minutos into v_tempo from loja_config where loja_id = p_loja_id;
  update pedidos
  set status = p_status,
      pronto_estimado_em = case when p_status = 'em_preparo' then now() + make_interval(mins => coalesce(v_tempo, 20)) else pronto_estimado_em end,
      atualizado_em = now()
  where id = v_id;
  return true;
end;
$$;

revoke all on function public.food99_registrar_pedido(uuid, jsonb, text) from public, anon, authenticated;
revoke all on function public.food99_atualizar_status(uuid, text, text, jsonb) from public, anon, authenticated;
grant execute on function public.food99_registrar_pedido(uuid, jsonb, text) to service_role;
grant execute on function public.food99_atualizar_status(uuid, text, text, jsonb) to service_role;

alter table public.eventos_saude drop constraint if exists eventos_saude_tipo_check;
alter table public.eventos_saude add constraint eventos_saude_tipo_check
  check (tipo in ('cobranca', 'webhook_pagamento', 'ifood_polling', '99food_webhook', 'ifood_shipping'));


-- ============================================================
-- 2026-12-17: estoque por produto, taxa com conciliação e estorno manual
-- (conteúdo de migrations-aplicadas/2026-12-17_estoque.sql; o bloco $patch$ altera _criar_pedido_core)
-- ============================================================
-- se alguma tabela estiver ocupada, desiste em vez de segurar o checkout e o polling do iFood na fila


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

-- 2026-12-18_estoque_contagem (aplicada em 2026-12-17)
alter table estoque_produtos
  add column contado_em timestamptz,
  add column contado_por uuid;

create function estoque_contar(p_produto_id uuid, p_contagem integer, p_saldo_visto integer, p_mov_visto bigint, p_chave uuid)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_loja uuid;
  v_saldo integer;
  v_mov bigint;
  v_delta integer;
begin
  select loja_id, saldo into v_loja, v_saldo from estoque_produtos where produto_id = p_produto_id and ativo for update;
  if v_loja is null or not is_admin_da_loja(v_loja) then
    raise exception 'Produto não encontrado ou sem controle de estoque.';
  end if;
  if p_chave is null then
    raise exception 'Chave da operação ausente.';
  end if;
  if p_contagem is null or p_contagem < 0 then
    raise exception 'Informe a quantidade contada (zero ou mais).';
  end if;
  if exists (select 1 from estoque_movimentos where chave = p_chave and loja_id = v_loja) then
    return jsonb_build_object('status', 'ok', 'saldo', v_saldo);
  end if;

  select coalesce(max(id), 0) into v_mov from estoque_movimentos where produto_id = p_produto_id;
  if p_saldo_visto is distinct from v_saldo or p_mov_visto is distinct from v_mov then
    return jsonb_build_object('status', 'mudou', 'saldo', v_saldo);
  end if;

  v_delta := p_contagem - v_saldo;
  if v_delta <> 0 then
    insert into estoque_movimentos (loja_id, produto_id, tipo, delta, saldo_depois, motivo, usuario_id, chave)
    values (v_loja, p_produto_id, 'ajuste', v_delta, p_contagem, 'Contagem rápida', auth.uid(), p_chave);
  end if;
  update estoque_produtos set saldo = p_contagem, contado_em = now(), contado_por = auth.uid() where produto_id = p_produto_id;
  return jsonb_build_object('status', 'ok', 'saldo', p_contagem);
end;
$$;

revoke all on function estoque_contar(uuid, integer, integer, bigint, uuid) from public, anon;
grant execute on function estoque_contar(uuid, integer, integer, bigint, uuid) to authenticated, service_role;

-- ===== 2026-12-19_expedicao (aplicada em 17/12/2026; substitui atualizar_status_pedido, atualizar_entrega_pedido e vw_pedidos_admin acima) =====
-- Aplicada em produção em 17/12/2026. Fase 5 (Expedição na tela de Pedidos).
-- 1) horários confiáveis de pronto / saída / conclusão, por trigger (pedido antigo fica nulo);
-- 2) responsável pela entrega própria (nome, em pedidos.entrega_dados);
-- 3) saída confirmada pelo iFood (evento DSP), só service_role;
-- 4) dois operadores: status e entrega passam a travar a linha, e pedido encerrado não muda mais.


alter table pedidos
  add column pronto_em timestamptz,
  add column saiu_em timestamptz,
  add column concluido_em timestamptz;

create or replace view vw_pedidos_admin with (security_invoker = true) as
  select id, cliente_id, status, valor_total, pagamento_gateway, pagamento_metodo, pagamento_referencia,
         criado_em, atualizado_em, loja_id, pronto_estimado_em, origem, origem_pedido_id, origem_codigo,
         cliente_nome_externo, cliente_celular_externo, origem_dados, tipo_entrega, endereco_entrega,
         distancia_km, taxa_entrega, entrega_status, entrega_dados,
         pronto_em, saiu_em, concluido_em
    from pedidos
   where status <> 'aguardando_pagamento';

create function _pedidos_marcar_horarios() returns trigger language plpgsql set search_path to 'public' as $$
begin
  if new.status = 'finalizado' and old.status is distinct from 'finalizado' then
    new.pronto_em := coalesce(new.pronto_em, now());
  end if;
  if new.entrega_status = 'a_caminho' and old.entrega_status is distinct from 'a_caminho' then
    new.saiu_em := coalesce(new.saiu_em, now());
  end if;
  if new.status = 'retirado' and old.status is distinct from 'retirado' then
    new.concluido_em := coalesce(new.concluido_em, now());
  end if;
  return new;
end;
$$;
revoke all on function _pedidos_marcar_horarios() from public, anon, authenticated;

create trigger pedidos_marcar_horarios before update of status, entrega_status on pedidos
  for each row execute function _pedidos_marcar_horarios();

create or replace function public.atualizar_status_pedido(p_id uuid, p_novo_status text)
 returns void
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_loja_id uuid;
  v_tempo_preparo int;
  v_acrescimo int;
  v_status text;
begin
  -- trava a linha: dois operadores no mesmo pedido passam um de cada vez
  select loja_id, status into v_loja_id, v_status from pedidos where id = p_id for update;
  if v_loja_id is null then
    raise exception 'Pedido não encontrado';
  end if;

  if not is_admin_da_loja(v_loja_id) then
    raise exception 'Apenas o admin da loja pode alterar o status do pedido';
  end if;
  if p_novo_status not in ('em_preparo','finalizado','retirado','cancelado') then
    raise exception 'Status inválido: %', p_novo_status;
  end if;

  if v_status in ('retirado', 'cancelado') then
    if v_status = p_novo_status then return; end if;
    raise exception 'Este pedido já foi encerrado por outra ação. Atualize a fila.';
  end if;

  if p_novo_status = 'em_preparo' then
    select tempo_preparo_minutos into v_tempo_preparo from loja_config where loja_id = v_loja_id;
    select case when tipo_entrega = 'entrega' then coalesce((select entrega_acrescimo_min from loja_config where loja_id = v_loja_id), 0) else 0 end
      into v_acrescimo from pedidos where id = p_id;
    update pedidos
    set status = p_novo_status,
        pronto_estimado_em = now() + make_interval(mins => coalesce(v_tempo_preparo, 20) + coalesce(v_acrescimo, 0)),
        atualizado_em = now()
    where id = p_id;
  else
    update pedidos set status = p_novo_status, atualizado_em = now() where id = p_id;
  end if;
end;
$function$;

create or replace function public.atualizar_entrega_pedido(p_id uuid, p_entrega_status text)
 returns void
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_loja uuid;
  v_tipo text;
  v_status text;
  v_entrega text;
  v_origem text;
  v_tipo_externo text;
  v_entregue_por text;
begin
  select loja_id, tipo_entrega, status, entrega_status, origem, origem_dados->>'tipo', origem_dados->>'entregue_por'
    into v_loja, v_tipo, v_status, v_entrega, v_origem, v_tipo_externo, v_entregue_por
    from pedidos where id = p_id for update;
  if v_loja is null then
    raise exception 'Pedido não encontrado';
  end if;
  if not is_admin_da_loja(v_loja) then
    raise exception 'Apenas o admin da loja pode alterar a entrega do pedido';
  end if;
  if not (v_tipo = 'entrega' or (v_origem = 'ifood' and v_tipo_externo = 'entrega' and v_entregue_por = 'MERCHANT')) then
    raise exception 'Este pedido não é de entrega.';
  end if;
  v_entrega := coalesce(v_entrega, 'aguardando_despacho');

  if p_entrega_status = 'a_caminho' then
    if v_status not in ('em_preparo', 'recebido', 'finalizado') or v_entrega <> 'aguardando_despacho' then
      raise exception 'Este pedido não pode sair para entrega agora.';
    end if;
    update pedidos set status = 'finalizado', entrega_status = 'a_caminho', atualizado_em = now() where id = p_id;
  elsif p_entrega_status = 'entregue' then
    if v_status <> 'finalizado' or v_entrega <> 'a_caminho' then
      raise exception 'O pedido precisa estar a caminho para ser marcado como entregue.';
    end if;
    update pedidos set status = 'retirado', entrega_status = 'entregue', atualizado_em = now() where id = p_id;
  else
    raise exception 'Andamento de entrega inválido: %', p_entrega_status;
  end if;
end;
$function$;

create function pedido_definir_responsavel(p_id uuid, p_nome text, p_visto text)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  p pedidos%rowtype;
  v_nome text := nullif(btrim(coalesce(p_nome, '')), '');
  v_atual text;
begin
  select * into p from pedidos where id = p_id for update;
  if p.id is null or not is_admin_da_loja(p.loja_id) then
    raise exception 'Pedido não encontrado';
  end if;
  if not (p.tipo_entrega = 'entrega' or (p.origem = 'ifood' and p.origem_dados->>'tipo' = 'entrega' and p.origem_dados->>'entregue_por' = 'MERCHANT')) then
    raise exception 'A entrega deste pedido não é da loja.';
  end if;
  if p.status <> 'finalizado' or coalesce(p.entrega_status, 'aguardando_despacho') <> 'aguardando_despacho' or p.saiu_em is not null then
    raise exception 'O entregador só pode ser definido com o pedido em Prontos.';
  end if;
  if char_length(coalesce(v_nome, '')) > 60 then
    raise exception 'Use um nome de até 60 caracteres.';
  end if;
  v_atual := nullif(p.entrega_dados->>'responsavel', '');
  if v_atual is not distinct from v_nome then
    return jsonb_build_object('status', 'ok', 'responsavel', v_atual);
  end if;
  if v_atual is distinct from nullif(p_visto, '') then
    return jsonb_build_object('status', 'mudou', 'responsavel', v_atual);
  end if;
  update pedidos
     set entrega_dados = case when v_nome is null then coalesce(entrega_dados, '{}'::jsonb) - 'responsavel'
                              else coalesce(entrega_dados, '{}'::jsonb) || jsonb_build_object('responsavel', v_nome) end,
         atualizado_em = now()
   where id = p_id;
  return jsonb_build_object('status', 'ok', 'responsavel', v_nome);
end;
$$;
revoke all on function pedido_definir_responsavel(uuid, text, text) from public, anon;
grant execute on function pedido_definir_responsavel(uuid, text, text) to authenticated, service_role;

create function ifood_registrar_saida(p_loja_id uuid, p_origem_pedido_id text, p_quando timestamptz)
returns boolean
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  update pedidos
     set saiu_em = coalesce(p_quando, now()),
         entrega_status = case when origem_dados->>'entregue_por' = 'MERCHANT' then 'a_caminho' else entrega_status end,
         atualizado_em = now()
   where loja_id = p_loja_id and origem = 'ifood' and origem_pedido_id = p_origem_pedido_id
     and origem_dados->>'tipo' = 'entrega' and status = 'finalizado' and saiu_em is null;
  return found;
end;
$$;
revoke all on function ifood_registrar_saida(uuid, text, timestamptz) from public, anon, authenticated;
grant execute on function ifood_registrar_saida(uuid, text, timestamptz) to service_role;

-- Promoções com margem (migrations-aplicadas/2026-12-20_promocoes_margem.sql)
-- custo variável por produto (e por tamanho, pelo nome; '' = sem tamanho). Fora de `produtos`, que é de leitura pública.
create table produto_custos (
  produto_id uuid not null references produtos(id) on delete cascade,
  tamanho_nome text not null default '',
  loja_id uuid not null references lojas(id) on delete cascade,
  insumos numeric(10,2) not null check (insumos >= 0),
  embalagem numeric(10,2) check (embalagem >= 0),
  outros numeric(10,2) check (outros >= 0),
  atualizado_em timestamptz not null default now(),
  primary key (produto_id, tamanho_nome)
);
create index idx_produto_custos_loja on produto_custos (loja_id);
alter table produto_custos enable row level security;
create policy "produto_custos: admin da loja" on produto_custos for all
  using (is_admin_da_loja(loja_id))
  with check (is_admin_da_loja(loja_id) and exists (select 1 from produtos p where p.id = produto_id and p.loja_id = produto_custos.loja_id));
revoke all on produto_custos from anon, authenticated;
grant select, insert, update, delete on produto_custos to authenticated;
grant all on produto_custos to service_role;

-- simulações salvas. O checkout nunca lê esta tabela: rascunho não mexe no preço público.
create table promocao_rascunhos (
  id uuid primary key default gen_random_uuid(),
  loja_id uuid not null references lojas(id) on delete cascade,
  produto_id uuid not null references produtos(id) on delete cascade,
  nome text not null check (length(trim(nome)) between 1 and 120),
  dados jsonb not null check (pg_column_size(dados) < 4000),
  atualizado_em timestamptz not null default now()
);
create index idx_promocao_rascunhos_loja on promocao_rascunhos (loja_id, atualizado_em desc);
alter table promocao_rascunhos enable row level security;
create policy "promocao_rascunhos: admin da loja" on promocao_rascunhos for all
  using (is_admin_da_loja(loja_id))
  with check (is_admin_da_loja(loja_id) and exists (select 1 from produtos p where p.id = produto_id and p.loja_id = promocao_rascunhos.loja_id));
revoke all on promocao_rascunhos from anon, authenticated;
grant select, insert, update, delete on promocao_rascunhos to authenticated;
grant all on promocao_rascunhos to service_role;

-- promoção aplicada a cada item vendido, com o custo cadastrado naquele momento.
-- promocao_id sem FK de propósito: apagar ou editar a promoção não mexe no histórico.
-- Tabela separada de pedido_itens porque o cliente lê os itens dele e não pode ver custo.
create table pedido_item_promocoes (
  pedido_item_id uuid primary key references pedido_itens(id) on delete cascade,
  pedido_id uuid not null references pedidos(id) on delete cascade,
  loja_id uuid not null references lojas(id) on delete cascade,
  promocao_id uuid not null,
  promocao_nome text not null,
  percentual numeric(5,2) not null,
  custo_unitario numeric(10,2),
  criado_em timestamptz not null default now()
);
create index idx_pedido_item_promocoes_loja on pedido_item_promocoes (loja_id);
create index idx_pedido_item_promocoes_pedido on pedido_item_promocoes (pedido_id);
alter table pedido_item_promocoes enable row level security;
create policy "pedido_item_promocoes: admin da loja le" on pedido_item_promocoes for select using (is_admin_da_loja(loja_id));
revoke all on pedido_item_promocoes from anon, authenticated;
grant select on pedido_item_promocoes to authenticated;
grant all on pedido_item_promocoes to service_role;

create function _promocao_vincular_item() returns trigger
language plpgsql security definer set search_path to 'public' as $$
declare
  v_loja uuid;
  v_categoria text;
  v_promo promocoes%rowtype;
  v_custo numeric(10,2);
begin
  if new.produto_id is null or new.preco_original is null or new.preco_no_momento >= new.preco_original then
    return null;
  end if;
  -- registro pra relatório: qualquer problema aqui não pode derrubar uma venda
  begin
    select loja_id into v_loja from pedidos where id = new.pedido_id and origem = 'proprio';
    if v_loja is null then return null; end if;
    select categoria into v_categoria from produtos where id = new.produto_id and loja_id = v_loja;
    -- mesma regra de percentual_promocao (maior vigente); empate: a do produto, depois a mais antiga
    select * into v_promo from promocoes
     where loja_id = v_loja and ativa
       and (inicio is null or inicio <= now()) and (fim is null or fim > now())
       and ((escopo = 'produto' and produto_id = new.produto_id) or (escopo = 'categoria' and categoria is not distinct from v_categoria))
     order by percentual desc, (escopo = 'produto') desc, criado_em, id
     limit 1;
    if v_promo.id is null then return null; end if;
    select insumos + coalesce(embalagem, 0) + coalesce(outros, 0) into v_custo
      from produto_custos where produto_id = new.produto_id and tamanho_nome = coalesce(new.tamanho_nome, '');
    insert into pedido_item_promocoes (pedido_item_id, pedido_id, loja_id, promocao_id, promocao_nome, percentual, custo_unitario)
    values (new.id, new.pedido_id, v_loja, v_promo.id, v_promo.nome, v_promo.percentual, v_custo);
  exception when others then
    raise warning 'promocao_vincular_item: %', sqlerrm;
  end;
  return null;
end $$;
revoke all on function _promocao_vincular_item() from public, anon, authenticated;

create trigger pedido_itens_vincular_promocao after insert on pedido_itens
  for each row execute function _promocao_vincular_item();

-- Resultados por campanha e produto. Pedido conta pela data da confirmação do pagamento (transacoes.criado_em).
create function promocao_resultados(p_loja_id uuid, p_de timestamptz, p_ate timestamptz)
returns jsonb
language plpgsql stable security definer set search_path to 'public' as $$
declare r jsonb;
begin
  if not is_admin_da_loja(p_loja_id) then raise exception 'Sem acesso a esta loja.'; end if;
  with itens as (
    select l.promocao_id, l.promocao_nome, l.percentual, l.custo_unitario,
           i.produto_id, i.nome_produto_no_momento as produto, coalesce(i.tamanho_nome, '') as tamanho,
           i.quantidade as q, i.preco_no_momento as preco, i.preco_original as original,
           jsonb_array_length(coalesce(i.opcoes, '[]'::jsonb)) > 0
             and exists (select 1 from jsonb_array_elements(i.opcoes) o where coalesce((o->>'preco')::numeric, 0) > 0) as complemento_pago,
           p.id as pedido_id, p.status, p.estorno_pendente_em, p.estorno_feito_em,
           g.taxa * (i.preco_no_momento * i.quantidade) / nullif(t.valor, 0) as taxa,
           g.pedido_id is null and t.taxa_pendente as taxa_aguardando
      from pedido_item_promocoes l
      join pedido_itens i on i.id = l.pedido_item_id
      join pedidos p on p.id = l.pedido_id
      join transacoes t on t.pedido_id = p.id
      left join gateway_taxas g on g.pedido_id = p.id
     where l.loja_id = p_loja_id and p.loja_id = p_loja_id
       and t.criado_em >= p_de and t.criado_em < p_ate
       and p.status <> 'aguardando_pagamento'
  ), grupos as (
    select promocao_id, promocao_nome, percentual, produto_id, produto, tamanho,
      count(distinct pedido_id) filter (where status <> 'cancelado') as pedidos,
      coalesce(sum(q) filter (where status <> 'cancelado'), 0) as unidades,
      coalesce(sum(preco * q) filter (where status <> 'cancelado'), 0) as receita,
      coalesce(sum((original - preco) * q) filter (where status <> 'cancelado'), 0) as desconto,
      coalesce(sum(q) filter (where status <> 'cancelado' and custo_unitario is not null and not complemento_pago), 0) as unidades_com_custo,
      coalesce(sum(preco * q) filter (where status <> 'cancelado' and custo_unitario is not null and not complemento_pago), 0) as receita_com_custo,
      coalesce(sum(custo_unitario * q) filter (where status <> 'cancelado' and not complemento_pago), 0) as custo,
      coalesce(sum(taxa) filter (where status <> 'cancelado' and custo_unitario is not null and not complemento_pago), 0) as taxa,
      coalesce(sum(q) filter (where status <> 'cancelado' and custo_unitario is not null and not complemento_pago and taxa is null), 0) as unidades_sem_taxa,
      coalesce(sum(q) filter (where status <> 'cancelado' and taxa_aguardando), 0) as unidades_taxa_aguardando,
      coalesce(sum(q) filter (where status <> 'cancelado' and complemento_pago), 0) as unidades_complemento_pago,
      coalesce(sum(q) filter (where status = 'cancelado'), 0) as unidades_canceladas,
      count(distinct pedido_id) filter (where status = 'cancelado') as pedidos_cancelados,
      count(distinct pedido_id) filter (where estorno_feito_em is not null) as estornos_feitos,
      count(distinct pedido_id) filter (where estorno_pendente_em is not null and estorno_feito_em is null) as estornos_pendentes
    from itens group by 1, 2, 3, 4, 5, 6
  )
  select jsonb_build_object(
    'grupos', coalesce((select jsonb_agg(to_jsonb(grupos) || jsonb_build_object('taxa', round(taxa, 2)) order by receita desc) from grupos), '[]'::jsonb),
    'sem_vinculo', (
      select jsonb_build_object(
        'com_desconto', coalesce(sum(i.quantidade) filter (where i.preco_no_momento < i.preco_original and l.pedido_item_id is null), 0),
        'sem_registro', coalesce(sum(i.quantidade) filter (where i.preco_original is null), 0))
      from pedidos p
      join transacoes t on t.pedido_id = p.id
      join pedido_itens i on i.pedido_id = p.id
      left join pedido_item_promocoes l on l.pedido_item_id = i.id
      where p.loja_id = p_loja_id and p.origem = 'proprio' and p.status not in ('aguardando_pagamento', 'cancelado')
        and t.criado_em >= p_de and t.criado_em < p_ate)
  ) into r;
  return r;
end $$;
revoke all on function promocao_resultados(uuid, timestamptz, timestamptz) from public, anon;
grant execute on function promocao_resultados(uuid, timestamptz, timestamptz) to authenticated, service_role;

-- Vendas de um produto no site num período e na mesma faixa (mesmos dias da semana) logo antes.
create function promocao_comparativo(p_loja_id uuid, p_produto_id uuid, p_de timestamptz, p_ate timestamptz)
returns jsonb
language plpgsql stable security definer set search_path to 'public' as $$
declare
  v_recuo interval := make_interval(days => (ceil(extract(epoch from p_ate - p_de) / 604800.0) * 7)::int);
  r jsonb;
begin
  if not is_admin_da_loja(p_loja_id) then raise exception 'Sem acesso a esta loja.'; end if;
  with faixas as (
    select 'atual' as nome, p_de as de, p_ate as ate
    union all select 'anterior', p_de - v_recuo, p_ate - v_recuo
  )
  select jsonb_object_agg(f.nome, jsonb_build_object('de', f.de, 'ate', f.ate, 'unidades', v.unidades, 'receita', v.receita))
    into r
  from faixas f
  cross join lateral (
    select coalesce(sum(i.quantidade), 0) as unidades, coalesce(sum(i.preco_no_momento * i.quantidade), 0) as receita
      from pedidos p
      join transacoes t on t.pedido_id = p.id
      join pedido_itens i on i.pedido_id = p.id
     where p.loja_id = p_loja_id and p.origem = 'proprio' and p.status not in ('aguardando_pagamento', 'cancelado')
       and i.produto_id = p_produto_id and t.criado_em >= f.de and t.criado_em < f.ate
  ) v;
  return r;
end $$;
revoke all on function promocao_comparativo(uuid, uuid, timestamptz, timestamptz) from public, anon;
grant execute on function promocao_comparativo(uuid, uuid, timestamptz, timestamptz) to authenticated, service_role;

-- Fase 7: frete e margem por região (2026-12-21). O bloco DO ajusta _criar_pedido_core: o pedido mínimo passa a ser o da faixa, quando houver.
-- Fase 7: frete e contribuição por faixa de entrega.
-- Acrescenta: 5 tabelas (só admin da loja), 2 gatilhos, pedido mínimo por faixa e duas RPCs.
-- Altera: UMA linha de _criar_pedido_core (de onde vem o mínimo da entrega; retirada não passa por ela) e o corpo
-- de criar_pedido_entrega (confere a taxa contra a regra vigente e grava a faixa). Assinaturas e permissões iguais.

set local lock_timeout = '5s';

-- faixa que cobre a distância, mesma regra de faixaPorDistancia() em src/lib/entrega/faixas.ts
create function _entrega_faixa(p_faixas jsonb, p_km numeric) returns jsonb
language sql immutable set search_path to 'public' as $$
  with f as (
    select round((e->>'ate_km')::numeric, 2) as ate, round((e->>'taxa')::numeric, 2) as taxa, e
      from jsonb_array_elements(case when jsonb_typeof(p_faixas) = 'array' then p_faixas else '[]'::jsonb end) e
     where jsonb_typeof(e->'ate_km') = 'number' and jsonb_typeof(e->'taxa') = 'number'
       and (e->>'ate_km')::numeric > 0 and (e->>'taxa')::numeric >= 0
  ), o as (
    select *, coalesce(lag(ate) over (order by ate), 0) as de from f
  )
  select jsonb_build_object('de_km', de, 'ate_km', ate, 'taxa', taxa,
           'pedido_minimo', case when jsonb_typeof(e->'pedido_minimo') = 'number' and (e->>'pedido_minimo')::numeric between 0 and 10000
                                 then round((e->>'pedido_minimo')::numeric, 2) end)
    from o where p_km >= 0 and ate >= p_km order by ate limit 1
$$;
revoke all on function _entrega_faixa(jsonb, numeric) from public, anon, authenticated;

create function _entrega_minimo(p_loja_id uuid, p_km numeric, p_global numeric) returns numeric
language sql stable security definer set search_path to 'public' as $$
  select coalesce((_entrega_faixa(faixas_entrega, p_km)->>'pedido_minimo')::numeric, p_global)
    from loja_config where loja_id = p_loja_id
$$;
revoke all on function _entrega_minimo(uuid, numeric, numeric) from public, anon, authenticated;

-- patch cirúrgico sobre a função que está no banco (ela já foi alterada por outras fases)
do $$
declare
  v_def text := pg_get_functiondef('public._criar_pedido_core(uuid,uuid,jsonb,text,text,jsonb,numeric,numeric)'::regprocedure);
  v_de text := 'into v_entrega_ativa, v_minimo from loja_config where loja_id = p_loja_id;';
  v_para text := 'into v_entrega_ativa, v_minimo from loja_config where loja_id = p_loja_id; v_minimo := coalesce(_entrega_minimo(p_loja_id, p_distancia, v_minimo), v_minimo);';
begin
  if (length(v_def) - length(replace(v_def, v_de, ''))) / length(v_de) <> 1 or position('_entrega_minimo' in v_def) > 0 then
    raise exception '_criar_pedido_core não está como esperado';
  end if;
  execute replace(v_def, v_de, v_para);
end $$;

-- faixa (ou zona) da venda. Tabela separada: o cliente lê `pedidos`. de_km/ate_km ficam nulos quando o
-- pedido veio de uma zona desenhada no mapa (zona_nome preenchido); a distância segue em pedidos.distancia_km.
create table pedido_entrega_faixas (
  pedido_id uuid primary key references pedidos(id) on delete cascade,
  loja_id uuid not null references lojas(id) on delete cascade,
  de_km numeric(6,2),
  ate_km numeric(6,2),
  zona_nome text
);
create index idx_pedido_entrega_faixas_loja on pedido_entrega_faixas (loja_id);
alter table pedido_entrega_faixas enable row level security;
create policy "pedido_entrega_faixas: admin da loja le" on pedido_entrega_faixas for select using (is_admin_da_loja(loja_id));
revoke all on pedido_entrega_faixas from anon, authenticated;
grant select on pedido_entrega_faixas to authenticated;
grant all on pedido_entrega_faixas to service_role;

-- ponto dentro do polígono (ray casting), mesma regra de pontoEmPoligono() em src/lib/entrega/zonas.ts.
create function _ponto_em_poligono(p_pontos jsonb, p_lat numeric, p_lng numeric) returns boolean
language plpgsql immutable set search_path to 'public' as $$
declare
  n int := jsonb_array_length(p_pontos);
  i int; j int;
  yi numeric; xi numeric; yj numeric; xj numeric;
  dentro boolean := false;
begin
  if n < 3 or p_lat is null or p_lng is null then return false; end if;
  j := n - 1;
  for i in 0 .. n - 1 loop
    yi := (p_pontos->i->>0)::numeric; xi := (p_pontos->i->>1)::numeric;
    yj := (p_pontos->j->>0)::numeric; xj := (p_pontos->j->>1)::numeric;
    if (yi > p_lat) is distinct from (yj > p_lat) and p_lng < (xj - xi) * (p_lat - yi) / (yj - yi) + xi then
      dentro := not dentro;
    end if;
    j := i;
  end loop;
  return dentro;
end $$;
revoke all on function _ponto_em_poligono(jsonb, numeric, numeric) from public, anon, authenticated;

-- primeira zona ativa (na ordem salva) cujo polígono contém o ponto, mesma regra de zonaDoPonto().
create function _entrega_zona(p_zonas jsonb, p_lat numeric, p_lng numeric) returns jsonb
language plpgsql immutable set search_path to 'public' as $$
declare
  z jsonb;
begin
  if jsonb_typeof(p_zonas) <> 'array' or p_lat is null or p_lng is null then return null; end if;
  for z in select * from jsonb_array_elements(p_zonas) loop
    if coalesce((z->>'ativa')::boolean, true)
       and jsonb_typeof(z->'pontos') = 'array' and jsonb_array_length(z->'pontos') >= 3
       and jsonb_typeof(z->'taxa') = 'number' and (z->>'taxa')::numeric >= 0
       and _ponto_em_poligono(z->'pontos', p_lat, p_lng) then
      return jsonb_build_object(
        'nome', z->>'nome', 'taxa', round((z->>'taxa')::numeric, 2),
        'pedido_minimo', case when jsonb_typeof(z->'pedido_minimo') = 'number' and (z->>'pedido_minimo')::numeric between 0 and 10000
                              then round((z->>'pedido_minimo')::numeric, 2) end);
    end if;
  end loop;
  return null;
end $$;
revoke all on function _entrega_zona(jsonb, numeric, numeric) from public, anon, authenticated;

create or replace function criar_pedido_entrega(
  p_cliente_id uuid, p_loja_id uuid, p_itens jsonb, p_gateway text, p_metodo text,
  p_entrega jsonb, p_taxa numeric, p_distancia numeric
) returns uuid
language plpgsql security definer set search_path to 'public' as $$
declare
  v_cfg record;
  v_zona jsonb;
  v_faixa jsonb;
  v_id uuid;
begin
  if p_entrega is null then
    raise exception 'Endereço de entrega ausente.';
  end if;
  -- trava a regra até o fim da transação: ninguém publica outra taxa entre a conferência e o pedido
  select entrega_ativa, faixas_entrega, raio_max_km, zonas_entrega into v_cfg from loja_config where loja_id = p_loja_id for share;
  if found and v_cfg.entrega_ativa then
    v_zona := _entrega_zona(v_cfg.zonas_entrega, nullif(p_entrega->>'lat', '')::numeric, nullif(p_entrega->>'lng', '')::numeric);
    if v_zona is not null then
      if (v_zona->>'taxa')::numeric is distinct from round(coalesce(p_taxa, 0), 2) then
        raise exception 'entrega_regra_mudou';
      end if;
    else
      v_faixa := _entrega_faixa(v_cfg.faixas_entrega, p_distancia);
      if v_faixa is null or p_distancia > coalesce(v_cfg.raio_max_km, p_distancia)
         or (v_faixa->>'taxa')::numeric is distinct from round(coalesce(p_taxa, 0), 2) then
        raise exception 'entrega_regra_mudou';
      end if;
    end if;
  end if;
  v_id := _criar_pedido_core(p_cliente_id, p_loja_id, p_itens, p_gateway, p_metodo, p_entrega, p_taxa, p_distancia);
  if v_zona is not null then
    begin
      insert into pedido_entrega_faixas (pedido_id, loja_id, zona_nome) values (v_id, p_loja_id, v_zona->>'nome');
    exception when others then
      raise warning 'pedido_entrega_faixas: %', sqlerrm;
    end;
  elsif v_faixa is not null then
    begin
      insert into pedido_entrega_faixas (pedido_id, loja_id, de_km, ate_km)
      values (v_id, p_loja_id, (v_faixa->>'de_km')::numeric, (v_faixa->>'ate_km')::numeric);
    exception when others then
      raise warning 'pedido_entrega_faixas: %', sqlerrm;
    end;
  end if;
  return v_id;
end $$;

-- custo real pago pela loja naquela entrega
create table pedido_entrega_custos (
  pedido_id uuid primary key references pedidos(id) on delete cascade,
  loja_id uuid not null references lojas(id) on delete cascade,
  custo numeric(10,2) not null check (custo >= 0 and custo <= 10000),
  atualizado_em timestamptz not null default now()
);
create index idx_pedido_entrega_custos_loja on pedido_entrega_custos (loja_id);
alter table pedido_entrega_custos enable row level security;
create policy "pedido_entrega_custos: admin da loja" on pedido_entrega_custos for all
  using (is_admin_da_loja(loja_id))
  with check (is_admin_da_loja(loja_id) and exists (
    select 1 from pedidos p where p.id = pedido_id and p.loja_id = pedido_entrega_custos.loja_id and p.tipo_entrega = 'entrega' and p.origem = 'proprio'));
revoke all on pedido_entrega_custos from anon, authenticated;
grant select, insert, update, delete on pedido_entrega_custos to authenticated;
grant all on pedido_entrega_custos to service_role;

-- custo de referência por faixa (estimativa). Fora de loja_config, que é de leitura pública.
create table entrega_custos_referencia (
  loja_id uuid not null references lojas(id) on delete cascade,
  ate_km numeric(6,2) not null check (ate_km > 0),
  custo numeric(10,2) not null check (custo >= 0 and custo <= 10000),
  primary key (loja_id, ate_km)
);
alter table entrega_custos_referencia enable row level security;
create policy "entrega_custos_referencia: admin da loja" on entrega_custos_referencia for all
  using (is_admin_da_loja(loja_id)) with check (is_admin_da_loja(loja_id));
revoke all on entrega_custos_referencia from anon, authenticated;
grant select, insert, update, delete on entrega_custos_referencia to authenticated;
grant all on entrega_custos_referencia to service_role;

-- custo dos itens na hora da venda (só pedido de entrega própria)
create table pedido_item_custos (
  pedido_item_id uuid primary key references pedido_itens(id) on delete cascade,
  pedido_id uuid not null references pedidos(id) on delete cascade,
  loja_id uuid not null references lojas(id) on delete cascade,
  custo_unitario numeric(10,2) not null
);
create index idx_pedido_item_custos_pedido on pedido_item_custos (pedido_id);
create index idx_pedido_item_custos_loja on pedido_item_custos (loja_id);
alter table pedido_item_custos enable row level security;
create policy "pedido_item_custos: admin da loja le" on pedido_item_custos for select using (is_admin_da_loja(loja_id));
revoke all on pedido_item_custos from anon, authenticated;
grant select on pedido_item_custos to authenticated;
grant all on pedido_item_custos to service_role;

create function _entrega_snapshot_custo_item() returns trigger
language plpgsql security definer set search_path to 'public' as $$
begin
  if new.produto_id is null then return null; end if;
  -- registro pra relatório: qualquer problema aqui não pode derrubar uma venda
  begin
    insert into pedido_item_custos (pedido_item_id, pedido_id, loja_id, custo_unitario)
    select new.id, p.id, p.loja_id, c.insumos + coalesce(c.embalagem, 0) + coalesce(c.outros, 0)
      from pedidos p
      join produto_custos c on c.loja_id = p.loja_id and c.produto_id = new.produto_id and c.tamanho_nome = coalesce(new.tamanho_nome, '')
     where p.id = new.pedido_id and p.origem = 'proprio' and p.tipo_entrega = 'entrega';
  exception when others then
    raise warning 'entrega_snapshot_custo_item: %', sqlerrm;
  end;
  return null;
end $$;
revoke all on function _entrega_snapshot_custo_item() from public, anon, authenticated;
create trigger pedido_itens_snapshot_custo_entrega after insert on pedido_itens
  for each row execute function _entrega_snapshot_custo_item();

-- quem mudou a regra de entrega, quando e de quanto pra quanto (tela, simulador ou assistente)
create table entrega_regra_alteracoes (
  id bigint generated always as identity primary key,
  loja_id uuid not null references lojas(id) on delete cascade,
  usuario_id uuid,
  em timestamptz not null default now(),
  antes jsonb not null,
  depois jsonb not null
);
create index idx_entrega_regra_alteracoes_loja on entrega_regra_alteracoes (loja_id, em desc);
alter table entrega_regra_alteracoes enable row level security;
create policy "entrega_regra_alteracoes: admin da loja le" on entrega_regra_alteracoes for select using (is_admin_da_loja(loja_id));
revoke all on entrega_regra_alteracoes from anon, authenticated;
grant select on entrega_regra_alteracoes to authenticated;
grant all on entrega_regra_alteracoes to service_role;

create function _entrega_registrar_alteracao() returns trigger
language plpgsql security definer set search_path to 'public' as $$
declare
  a jsonb := jsonb_build_object('ativa', old.entrega_ativa, 'faixas', old.faixas_entrega, 'pedido_minimo', old.pedido_minimo_entrega, 'raio_max_km', old.raio_max_km);
  d jsonb := jsonb_build_object('ativa', new.entrega_ativa, 'faixas', new.faixas_entrega, 'pedido_minimo', new.pedido_minimo_entrega, 'raio_max_km', new.raio_max_km);
begin
  if a is distinct from d then
    insert into entrega_regra_alteracoes (loja_id, usuario_id, antes, depois) values (new.loja_id, auth.uid(), a, d);
  end if;
  return null;
end $$;
revoke all on function _entrega_registrar_alteracao() from public, anon, authenticated;
create trigger loja_config_registrar_regra_entrega
  after update of entrega_ativa, faixas_entrega, pedido_minimo_entrega, raio_max_km on loja_config
  for each row execute function _entrega_registrar_alteracao();

-- publica frete e mínimo de UMA faixa. p_minimo null = volta a usar o mínimo geral.
-- p_faixas_vistas é o que o lojista tinha na tela: se outra pessoa mudou no meio, recusa.
create function entrega_publicar_faixa(p_loja_id uuid, p_ate_km numeric, p_taxa numeric, p_minimo numeric, p_faixas_vistas jsonb, p_minimo_geral_visto numeric)
returns jsonb
language plpgsql security definer set search_path to 'public' as $$
declare
  v_faixas jsonb;
  v_geral numeric;
  v_novas jsonb;
begin
  if not is_admin_da_loja(p_loja_id) then raise exception 'Sem acesso a esta loja.'; end if;
  if p_taxa is null or p_taxa < 0 or p_taxa > 10000 then raise exception 'Frete inválido.'; end if;
  if p_minimo is not null and (p_minimo < 0 or p_minimo > 10000) then raise exception 'Pedido mínimo inválido.'; end if;
  select faixas_entrega, pedido_minimo_entrega into v_faixas, v_geral from loja_config where loja_id = p_loja_id for update;
  if v_faixas is distinct from p_faixas_vistas or v_geral is distinct from p_minimo_geral_visto then
    raise exception 'entrega_regra_conflito';
  end if;
  select jsonb_agg(
           case when round((e->>'ate_km')::numeric, 2) = round(p_ate_km, 2)
                then (e - 'pedido_minimo') || jsonb_build_object('taxa', round(p_taxa, 2))
                     || case when p_minimo is null then '{}'::jsonb else jsonb_build_object('pedido_minimo', round(p_minimo, 2)) end
                else e end order by n)
    into v_novas
    from jsonb_array_elements(coalesce(v_faixas, '[]'::jsonb)) with ordinality x(e, n);
  if not exists (select 1 from jsonb_array_elements(coalesce(v_faixas, '[]'::jsonb)) e where round((e->>'ate_km')::numeric, 2) = round(p_ate_km, 2)) then
    raise exception 'Esta faixa não existe mais.';
  end if;
  update loja_config set faixas_entrega = v_novas where loja_id = p_loja_id;
  return v_novas;
end $$;
revoke all on function entrega_publicar_faixa(uuid, numeric, numeric, numeric, jsonb, numeric) from public, anon;
grant execute on function entrega_publicar_faixa(uuid, numeric, numeric, numeric, jsonb, numeric) to authenticated, service_role;

-- pedidos pagos de entrega própria no período, sem dado pessoal. O cálculo é em src/lib/entrega/margem.ts.
create function entrega_analise(p_loja_id uuid, p_de timestamptz, p_ate timestamptz) returns jsonb
language plpgsql stable security definer set search_path to 'public' as $$
declare r jsonb;
begin
  if not is_admin_da_loja(p_loja_id) then raise exception 'Sem acesso a esta loja.'; end if;
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', p.id,
    'cancelado', p.status = 'cancelado',
    'estorno', case when p.estorno_feito_em is not null then 'feito' when p.estorno_pendente_em is not null then 'pendente' end,
    'de_km', f.de_km, 'ate_km', f.ate_km, 'distancia_km', p.distancia_km,
    'subtotal', p.valor_total - p.taxa_entrega,
    'frete', p.taxa_entrega,
    'taxa_pagamento', g.taxa,
    'custo_entrega', c.custo,
    'custo_itens', i.custo)), '[]'::jsonb)
  into r
  from pedidos p
  join transacoes t on t.pedido_id = p.id
  left join pedido_entrega_faixas f on f.pedido_id = p.id
  left join pedido_entrega_custos c on c.pedido_id = p.id
  left join gateway_taxas g on g.pedido_id = p.id
  left join lateral (
    -- null se algum item está sem custo gravado ou tem complemento pago (complemento não tem custo)
    select case when bool_and(k.custo_unitario is not null and not exists (
                  select 1 from jsonb_array_elements(coalesce(it.opcoes, '[]'::jsonb)) o where coalesce((o->>'preco')::numeric, 0) > 0))
                then sum(k.custo_unitario * it.quantidade) end as custo
      from pedido_itens it
      left join pedido_item_custos k on k.pedido_item_id = it.id
     where it.pedido_id = p.id
  ) i on true
  where p.loja_id = p_loja_id and p.origem = 'proprio' and p.tipo_entrega = 'entrega'
    and p.status <> 'aguardando_pagamento'
    and t.criado_em >= p_de and t.criado_em < p_ate;
  return r;
end $$;
revoke all on function entrega_analise(uuid, timestamptz, timestamptz) from public, anon;
grant execute on function entrega_analise(uuid, timestamptz, timestamptz) to authenticated, service_role;

-- ===== Fase 8: 2026-12-22_ingredientes.sql =====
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

-- ===== Fase 8: 2026-12-22_ingredientes_checkout.sql =====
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
-- (Fase 9 abaixo: aplicada em produção em 17/12, código não publicado)
-- Fase 9: extratos importados e conciliação de repasses. NÃO APLICADA em produção (aguarda autorização).
-- Só cria tabelas e funções novas; não altera pedidos, transações nem o checkout. Rollback ao lado.
-- Sem begin/commit: roda dentro da transação do apply_migration.

set local lock_timeout = '5s';

create table extrato_lotes (
  id uuid primary key default gen_random_uuid(),
  loja_id uuid not null references lojas(id) on delete cascade,
  origem text not null check (origem in ('ifood','mercado_pago','pagbank','banco')),
  arquivo_nome text not null check (length(arquivo_nome) between 1 and 200),
  arquivo_hash text not null check (arquivo_hash ~ '^[0-9a-f]{64}$'),
  periodo_ini date not null,
  periodo_fim date not null,
  linhas_validas integer not null,
  linhas_novas integer not null,
  linhas_duplicadas integer not null,
  importado_por uuid,
  criado_em timestamptz not null default now(),
  desfeito_em timestamptz,
  desfeito_por uuid,
  desfeito_motivo text
);
create index idx_extrato_lotes_loja on extrato_lotes (loja_id, origem, periodo_ini);
-- o mesmo arquivo não vira dois lotes ativos
create unique index uq_extrato_lotes_hash on extrato_lotes (loja_id, origem, arquivo_hash) where desfeito_em is null;

create table extrato_lancamentos (
  id uuid primary key default gen_random_uuid(),
  loja_id uuid not null references lojas(id) on delete cascade,
  lote_id uuid not null references extrato_lotes(id) on delete cascade,
  origem text not null check (origem in ('ifood','mercado_pago','pagbank','banco')),
  linha integer not null,
  data date not null,
  tipo text not null check (tipo in ('previsto','repasse','taxa','estorno','ajuste')),
  -- centavos com sinal: crédito > 0, débito < 0
  valor_centavos bigint not null check (valor_centavos <> 0 and abs(valor_centavos) < 100000000000),
  descricao text check (length(descricao) <= 200),
  id_externo text check (length(id_externo) <= 120),
  repasse text check (length(repasse) <= 120),
  pedido_ref text check (length(pedido_ref) <= 120),
  previsto_para date,
  fingerprint text not null,
  possivel_duplicidade boolean not null default false,
  -- a linha como veio no arquivo: nunca é alterada
  bruto jsonb not null,
  criado_em timestamptz not null default now(),
  desfeito_em timestamptz,
  check (tipo <> 'previsto' or valor_centavos > 0)
);
create index idx_extrato_lanc_loja on extrato_lancamentos (loja_id, origem, data);
create index idx_extrato_lanc_lote on extrato_lancamentos (lote_id);
create index idx_extrato_lanc_fp on extrato_lancamentos (loja_id, origem, fingerprint) where desfeito_em is null;
create unique index uq_extrato_lanc_id_externo on extrato_lancamentos (loja_id, origem, id_externo) where id_externo is not null and desfeito_em is null;

-- vínculo manual de um lançamento a um pedido e/ou a um repasse; o histórico fica (desfeito_em)
create table extrato_vinculos (
  id uuid primary key default gen_random_uuid(),
  loja_id uuid not null references lojas(id) on delete cascade,
  lancamento_id uuid not null references extrato_lancamentos(id) on delete cascade,
  pedido_id uuid references pedidos(id),
  repasse_chave text check (length(repasse_chave) <= 120),
  motivo text not null check (length(trim(motivo)) >= 3 and length(motivo) <= 300),
  usuario_id uuid,
  criado_em timestamptz not null default now(),
  desfeito_em timestamptz,
  desfeito_motivo text,
  check (pedido_id is not null or repasse_chave is not null)
);
create unique index uq_extrato_vinculo_ativo on extrato_vinculos (lancamento_id) where desfeito_em is null;
create index idx_extrato_vinculos_loja on extrato_vinculos (loja_id);

-- anotações de revisão: NUNCA confirmam recebimento, só registram o que o lojista conferiu
create table extrato_revisoes (
  id uuid primary key default gen_random_uuid(),
  loja_id uuid not null references lojas(id) on delete cascade,
  repasse_id text not null check (length(repasse_id) <= 300),
  nota text not null check (length(trim(nota)) >= 3 and length(nota) <= 500),
  usuario_id uuid,
  criado_em timestamptz not null default now()
);
create index idx_extrato_revisoes on extrato_revisoes (loja_id, repasse_id, criado_em desc);

alter table extrato_lotes enable row level security;
alter table extrato_lancamentos enable row level security;
alter table extrato_vinculos enable row level security;
alter table extrato_revisoes enable row level security;
create policy "extrato_lotes: admin da loja le" on extrato_lotes for select using (is_admin_da_loja(loja_id));
create policy "extrato_lancamentos: admin da loja le" on extrato_lancamentos for select using (is_admin_da_loja(loja_id));
create policy "extrato_vinculos: admin da loja le" on extrato_vinculos for select using (is_admin_da_loja(loja_id));
create policy "extrato_revisoes: admin da loja le" on extrato_revisoes for select using (is_admin_da_loja(loja_id));
revoke all on extrato_lotes, extrato_lancamentos, extrato_vinculos, extrato_revisoes from anon, authenticated;
grant select on extrato_lotes, extrato_lancamentos, extrato_vinculos, extrato_revisoes to authenticated;
grant all on extrato_lotes, extrato_lancamentos, extrato_vinculos, extrato_revisoes to service_role;

-- Prévia (p_confirmar = false) e importação (true), pela MESMA regra. O servidor da aplicação reanalisa o arquivo e manda as
-- linhas aqui; esta função valida tudo de novo. Linhas: [{linha, data, tipo, valor_centavos, descricao, id_externo, repasse,
-- pedido, previsto_para, bruto}].
-- Duplicidade: com id_externo, o id decide. Sem id, conta ocorrências: se o arquivo tem k linhas iguais e o banco já tem m
-- ativas, entram k - m. Isso cobre reenvio do mesmo arquivo, períodos sobrepostos e duas linhas legitimamente iguais.
create function extrato_importar(p_loja_id uuid, p_origem text, p_nome text, p_hash text, p_linhas jsonb, p_confirmar boolean)
returns jsonb
language plpgsql security definer set search_path to 'public' as $$
declare
  r record;
  v_erros jsonb := '[]'::jsonb;
  v_lote uuid;
  v_ini date;
  v_fim date;
  v_validas int := 0;
  v_novas int := 0;
  v_dups int := 0;
  v_possiveis int := 0;
  v_ja boolean;
  v_total int;
begin
  if not coalesce(is_admin_da_loja(p_loja_id), false) then raise exception 'Sem acesso a esta loja.'; end if;
  if p_origem is null or p_origem not in ('ifood','mercado_pago','pagbank','banco') then raise exception 'Origem inválida.'; end if;
  if p_hash is null or p_hash !~ '^[0-9a-f]{64}$' then raise exception 'Identificação do arquivo inválida.'; end if;
  if nullif(trim(p_nome), '') is null or length(p_nome) > 200 then raise exception 'Nome do arquivo inválido.'; end if;
  if jsonb_typeof(p_linhas) is distinct from 'array' then raise exception 'Linhas inválidas.'; end if;
  v_total := jsonb_array_length(p_linhas);
  if v_total = 0 or v_total > 5000 then raise exception 'O arquivo precisa ter de 1 a 5000 linhas.'; end if;

  -- importações da mesma loja e origem entram uma de cada vez: a contagem de duplicadas depende do que já está gravado
  perform pg_advisory_xact_lock(hashtextextended(p_loja_id::text || '|' || p_origem, 0));

  drop table if exists pg_temp._ext;
  create temp table _ext on commit drop as
  select
    (e->>'linha')::int as linha,
    (e->>'data')::date as data,
    e->>'tipo' as tipo,
    (e->>'valor_centavos')::bigint as valor,
    nullif(left(e->>'descricao', 200), '') as descricao,
    nullif(left(e->>'id_externo', 120), '') as id_externo,
    nullif(left(e->>'repasse', 120), '') as repasse,
    nullif(left(e->>'pedido', 120), '') as pedido,
    (e->>'previsto_para')::date as previsto_para,
    coalesce(e->'bruto', '{}'::jsonb) as bruto,
    null::text as erro,
    null::text as fp,
    0 as ordem,
    0 as k,
    false as nova
  from jsonb_array_elements(p_linhas) e;

  update _ext set erro = case
    when tipo is null or tipo not in ('previsto','repasse','taxa','estorno','ajuste') then 'Tipo inválido.'
    when valor is null or valor = 0 or abs(valor) >= 100000000000 then 'Valor inválido.'
    when tipo = 'previsto' and valor < 0 then 'Valor previsto não pode ser débito.'
    when data < date '2000-01-01' or data > date '2100-12-31' then 'Data fora do intervalo aceito.'
    else null end;

  update _ext set fp = md5(concat_ws('|', p_origem, data::text, tipo, valor::text, lower(trim(coalesce(descricao, ''))),
    lower(coalesce(repasse, '')), lower(coalesce(pedido, '')), coalesce(previsto_para::text, '')))
  where erro is null;

  -- id_externo repetido dentro do arquivo: só a primeira vale
  update _ext x set erro = 'id_externo repetido no arquivo (linha ' || y.primeira || ').'
  from (select id_externo, min(linha) as primeira from _ext where erro is null and id_externo is not null group by id_externo having count(*) > 1) y
  where x.erro is null and x.id_externo = y.id_externo and x.linha > y.primeira;

  -- id_externo já importado: igual = duplicada; com outro conteúdo = conflito (não grava)
  update _ext x set erro = 'id_externo já importado com valores diferentes (conferir o arquivo).'
  from extrato_lancamentos l
  where x.erro is null and x.id_externo is not null and l.loja_id = p_loja_id and l.origem = p_origem and l.id_externo = x.id_externo and l.desfeito_em is null and l.fingerprint <> x.fp;

  update _ext x set nova = not exists (select 1 from extrato_lancamentos l where l.loja_id = p_loja_id and l.origem = p_origem and l.id_externo = x.id_externo and l.desfeito_em is null)
  where x.erro is null and x.id_externo is not null;

  -- sem id: ocorrência dentro do arquivo versus o que o banco já tem
  update _ext x set ordem = o.n, k = o.total
  from (select linha, row_number() over (partition by fp order by linha) n, count(*) over (partition by fp) total from _ext where erro is null and id_externo is null) o
  where x.linha = o.linha and x.erro is null and x.id_externo is null;
  update _ext x set nova = x.ordem > (select count(*) from extrato_lancamentos l where l.loja_id = p_loja_id and l.origem = p_origem and l.fingerprint = x.fp and l.id_externo is null and l.desfeito_em is null)
  where x.erro is null and x.id_externo is null;

  select count(*), min(data), max(data) into v_validas, v_ini, v_fim from _ext where erro is null;
  select count(*) filter (where nova), count(*) filter (where not nova), count(*) filter (where nova and id_externo is null and k > 1)
    into v_novas, v_dups, v_possiveis from _ext where erro is null;
  select coalesce(jsonb_agg(jsonb_build_object('linha', linha, 'motivo', erro) order by linha), '[]'::jsonb) into v_erros from _ext where erro is not null;
  v_ja := exists (select 1 from extrato_lotes where loja_id = p_loja_id and origem = p_origem and arquivo_hash = p_hash and desfeito_em is null);

  if p_confirmar and v_validas > 0 and not v_ja then
    insert into extrato_lotes (loja_id, origem, arquivo_nome, arquivo_hash, periodo_ini, periodo_fim, linhas_validas, linhas_novas, linhas_duplicadas, importado_por)
    values (p_loja_id, p_origem, trim(p_nome), p_hash, v_ini, v_fim, v_validas, v_novas, v_dups, auth.uid()) returning id into v_lote;
    insert into extrato_lancamentos (loja_id, lote_id, origem, linha, data, tipo, valor_centavos, descricao, id_externo, repasse, pedido_ref, previsto_para, fingerprint, possivel_duplicidade, bruto)
    select p_loja_id, v_lote, p_origem, linha, data, tipo, valor, descricao, id_externo, repasse, pedido, previsto_para, fp, (id_externo is null and k > 1), bruto
    from _ext where erro is null and nova;
  end if;

  return jsonb_build_object('periodo_ini', v_ini, 'periodo_fim', v_fim, 'validas', v_validas, 'novas', v_novas, 'duplicadas', v_dups,
    'possiveis_duplicidades', v_possiveis, 'erros', v_erros, 'arquivo_ja_importado', v_ja, 'lote_id', v_lote, 'confirmado', v_lote is not null);
end $$;

-- desfaz um lote: as linhas ficam (com desfeito_em) e saem dos totais; um novo envio do mesmo arquivo passa a valer
create function extrato_desfazer(p_lote_id uuid, p_motivo text) returns void
language plpgsql security definer set search_path to 'public' as $$
declare v_loja uuid;
begin
  select loja_id into v_loja from extrato_lotes where id = p_lote_id and desfeito_em is null for update;
  if v_loja is null or not coalesce(is_admin_da_loja(v_loja), false) then raise exception 'Lote não encontrado.'; end if;
  if nullif(trim(p_motivo), '') is null or length(trim(p_motivo)) < 3 then raise exception 'Informe o motivo.'; end if;
  perform pg_advisory_xact_lock(hashtextextended(v_loja::text || '|' || (select origem from extrato_lotes where id = p_lote_id), 0));
  update extrato_lotes set desfeito_em = now(), desfeito_por = auth.uid(), desfeito_motivo = left(trim(p_motivo), 300) where id = p_lote_id;
  update extrato_lancamentos set desfeito_em = now() where lote_id = p_lote_id and desfeito_em is null;
  update extrato_vinculos set desfeito_em = now(), desfeito_motivo = 'lote desfeito' where desfeito_em is null and lancamento_id in (select id from extrato_lancamentos where lote_id = p_lote_id);
end $$;

-- vínculo manual: pedido e/ou repasse, sempre com motivo
create function extrato_vincular(p_lancamento_id uuid, p_pedido_id uuid, p_repasse text, p_motivo text) returns void
language plpgsql security definer set search_path to 'public' as $$
declare v_loja uuid;
begin
  select loja_id into v_loja from extrato_lancamentos where id = p_lancamento_id and desfeito_em is null for update;
  if v_loja is null or not coalesce(is_admin_da_loja(v_loja), false) then raise exception 'Lançamento não encontrado.'; end if;
  if nullif(trim(p_motivo), '') is null or length(trim(p_motivo)) < 3 then raise exception 'Informe o motivo do vínculo.'; end if;
  if p_pedido_id is null and nullif(trim(p_repasse), '') is null then raise exception 'Escolha um pedido ou um repasse.'; end if;
  if p_pedido_id is not null and not exists (select 1 from pedidos where id = p_pedido_id and loja_id = v_loja) then raise exception 'Pedido não encontrado nesta loja.'; end if;
  update extrato_vinculos set desfeito_em = now(), desfeito_motivo = 'substituído' where lancamento_id = p_lancamento_id and desfeito_em is null;
  insert into extrato_vinculos (loja_id, lancamento_id, pedido_id, repasse_chave, motivo, usuario_id)
  values (v_loja, p_lancamento_id, p_pedido_id, nullif(left(trim(p_repasse), 120), ''), left(trim(p_motivo), 300), auth.uid());
end $$;

create function extrato_desvincular(p_lancamento_id uuid, p_motivo text) returns void
language plpgsql security definer set search_path to 'public' as $$
declare v_loja uuid;
begin
  select loja_id into v_loja from extrato_lancamentos where id = p_lancamento_id for update;
  if v_loja is null or not coalesce(is_admin_da_loja(v_loja), false) then raise exception 'Lançamento não encontrado.'; end if;
  if nullif(trim(p_motivo), '') is null or length(trim(p_motivo)) < 3 then raise exception 'Informe o motivo.'; end if;
  update extrato_vinculos set desfeito_em = now(), desfeito_motivo = left(trim(p_motivo), 300) where lancamento_id = p_lancamento_id and desfeito_em is null;
end $$;

create function extrato_revisar(p_loja_id uuid, p_repasse_id text, p_nota text) returns void
language plpgsql security definer set search_path to 'public' as $$
begin
  if not coalesce(is_admin_da_loja(p_loja_id), false) then raise exception 'Sem acesso a esta loja.'; end if;
  if nullif(trim(p_nota), '') is null or length(trim(p_nota)) < 3 then raise exception 'Escreva a anotação.'; end if;
  insert into extrato_revisoes (loja_id, repasse_id, nota, usuario_id) values (p_loja_id, left(p_repasse_id, 300), left(trim(p_nota), 500), auth.uid());
end $$;

revoke all on function extrato_importar(uuid, text, text, text, jsonb, boolean) from public, anon;
revoke all on function extrato_desfazer(uuid, text) from public, anon;
revoke all on function extrato_vincular(uuid, uuid, text, text) from public, anon;
revoke all on function extrato_desvincular(uuid, text) from public, anon;
revoke all on function extrato_revisar(uuid, text, text) from public, anon;
grant execute on function extrato_importar(uuid, text, text, text, jsonb, boolean) to authenticated, service_role;
grant execute on function extrato_desfazer(uuid, text) to authenticated, service_role;
grant execute on function extrato_vincular(uuid, uuid, text, text) to authenticated, service_role;
grant execute on function extrato_desvincular(uuid, text) to authenticated, service_role;
grant execute on function extrato_revisar(uuid, text, text) to authenticated, service_role;

-- ===== 2026-12-24 múltiplas contas (A e B, aplicadas) e 2026-12-25 fonte de catálogo (C, NÃO aplicada) =====
-- integracao_autorizacoes(id, loja_id, provedor, access_token, refresh_token, token_expira_em, criado_em, atualizado_em)  -- só service_role
-- integracao_sessoes(id, loja_id, provedor, criado_por, user_code, authorization_code_verifier, expira_em, conexao_id, autorizacao_id, merchants_pendentes, criado_em)  -- só service_role
-- loja_integracoes + autorizacao_id, app_shop_id, nome_curto, (C) fonte_catalogo boolean (único por loja); unique(loja_id, provedor) REMOVIDA (B)
-- pedidos + integracao_id, origem_nome; ifood_eventos/food99_eventos/ifood_disputas + integracao_id; vw_pedidos_admin + integracao_id, origem_nome
-- produto_vinculos_externos(id, loja_id, integracao_id, item_externo_id, produto_id, criado_em, (C) tipo, tamanho_id, opcao_id, origem, confirmado_por, confirmado_em)
-- (C) fonte_catalogo_historico, estoque_regularizacoes, estoque_movimentos + pedido_item_id e tipo 'regularizacao'
-- Funções: integracao_multiplas_contas_ativas(), _item_externo_produto(), RPCs de pedido iFood/99Food com p_integracao_id, (C) integracao_definir_fonte_catalogo, estoque_regularizar_item

-- Migration C (fonte_catalogo_vinculos) APLICADA em 2026-12-18; restrição antiga de produto_vinculos_externos mantida. Ordem: publicar o código, depois supabase/migrations-pendentes/fonte_catalogo_d_remover_restricao_antiga.sql.

-- 2026-12-18: aplicadas em produção 2026-12-26_a (regularização/estorno), _b (extrato por conta) e _c (marketplace_pausas); ver migrations-aplicadas.

-- APLICADA em 2026-12-18: migrations-aplicadas/2026-12-27_tamanhos_adicionais_99food.sql
--   funções _composicao_ficha, _escolhas_item_externo; estoque_regularizar_item com p_tamanho_id/p_opcoes; origem 99food no extrato.

-- ===== 2026-12-28_view_pedidos_admin_invoker (aplicada em 18/12/2026). Ao recriar a view, repetir "with (security_invoker = true)". =====
-- Correção de segurança: a migration 2026-12-24_multiplas_contas_a recriou vw_pedidos_admin
-- sem "security_invoker", e a view passou a ignorar a RLS de pedidos.
alter view public.vw_pedidos_admin set (security_invoker = true);
revoke insert, update, delete, truncate, references, trigger on public.vw_pedidos_admin from public, anon, authenticated;
revoke select on public.vw_pedidos_admin from public, anon;
grant select on public.vw_pedidos_admin to authenticated;

-- Shipping do iFood (2026-12-28): entrega de pedido do site com entregador do iFood
-- Reserva o pedido para chamar o entregador: só uma vez por vez (evita dois cliques / duas abas = duas corridas cobradas).
-- Pedido tem que ser entrega do site, pago (em preparo ou pronto) e ainda sem saída; "cancelada" ou "falhou" podem tentar de novo.
create function public.entrega_ifood_iniciar(p_loja_id uuid, p_pedido_id uuid, p_dados jsonb)
returns boolean
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  update pedidos
     set entrega_dados = coalesce(entrega_dados, '{}'::jsonb) || jsonb_build_object('ifood', coalesce(p_dados, '{}'::jsonb) || jsonb_build_object('estado', 'registrando', 'atualizado_em', now())),
         atualizado_em = now()
   where id = p_pedido_id and loja_id = p_loja_id
     and origem = 'proprio'
     and tipo_entrega = 'entrega'
     and status in ('em_preparo', 'recebido', 'finalizado')
     and coalesce(entrega_status, 'aguardando_despacho') = 'aguardando_despacho'
     and (entrega_dados->'ifood' is null or entrega_dados->'ifood'->>'estado' in ('cancelada', 'falhou'));
  return found;
end;
$$;

-- Junta campos ao registro do iFood (id e link de rastreio depois do registro, motivo da falha, código de entrega...).
create function public.entrega_ifood_mesclar(p_loja_id uuid, p_pedido_id uuid, p_dados jsonb)
returns boolean
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  update pedidos
     set entrega_dados = coalesce(entrega_dados, '{}'::jsonb) || jsonb_build_object('ifood', coalesce(entrega_dados->'ifood', '{}'::jsonb) || coalesce(p_dados, '{}'::jsonb) || jsonb_build_object('atualizado_em', now())),
         atualizado_em = now()
   where id = p_pedido_id and loja_id = p_loja_id and entrega_dados->'ifood' is not null;
  return found;
end;
$$;

-- Aplica um evento do iFood ao pedido (achado pelo id da entrega). Guarda o estado (p_estado nulo = só junta os dados, ex.: código de entrega ou mudança de endereço); "em trânsito" e "concluída" também
-- movem o pedido (Em entrega / Entregue), do mesmo jeito que as telas da loja. Idempotente: repetir o evento não muda nada de novo.
create function public.entrega_ifood_aplicar(p_loja_id uuid, p_ship_id text, p_estado text, p_dados jsonb, p_quando timestamptz)
returns uuid
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_id uuid;
  v_status text;
  v_entrega text;
begin
  select id, status, entrega_status into v_id, v_status, v_entrega
    from pedidos
   where loja_id = p_loja_id and tipo_entrega = 'entrega' and entrega_dados->'ifood'->>'id' = p_ship_id
   for update;
  if v_id is null then
    return null;
  end if;

  update pedidos
     set entrega_dados = entrega_dados || jsonb_build_object('ifood', (entrega_dados->'ifood') || coalesce(p_dados, '{}'::jsonb) || case when p_estado is null then '{}'::jsonb else jsonb_build_object('estado', p_estado) end || jsonb_build_object('atualizado_em', coalesce(p_quando, now()))),
         atualizado_em = now()
   where id = v_id;

  if p_estado = 'em_transito' and v_status in ('em_preparo', 'recebido', 'finalizado') and coalesce(v_entrega, 'aguardando_despacho') = 'aguardando_despacho' then
    update pedidos set status = 'finalizado', entrega_status = 'a_caminho', saiu_em = coalesce(saiu_em, p_quando, now()) where id = v_id;
  elsif p_estado = 'concluida' and v_status in ('em_preparo', 'recebido', 'finalizado') then
    update pedidos set status = 'retirado', entrega_status = 'entregue', saiu_em = coalesce(saiu_em, p_quando, now()) where id = v_id;
  end if;
  return v_id;
end;
$$;

revoke all on function public.entrega_ifood_iniciar(uuid, uuid, jsonb) from public, anon, authenticated;
revoke all on function public.entrega_ifood_mesclar(uuid, uuid, jsonb) from public, anon, authenticated;
revoke all on function public.entrega_ifood_aplicar(uuid, text, text, jsonb, timestamptz) from public, anon, authenticated;
grant execute on function public.entrega_ifood_iniciar(uuid, uuid, jsonb) to service_role;
grant execute on function public.entrega_ifood_mesclar(uuid, uuid, jsonb) to service_role;
grant execute on function public.entrega_ifood_aplicar(uuid, text, text, jsonb, timestamptz) to service_role;

-- Shipping do iFood: registro de cada operacao (homologacao: logs 30 dias e metricas). 2026-12-29
create table if not exists public.ifood_shipping_operacoes (
  id uuid primary key default gen_random_uuid(),
  criado_em timestamptz not null default now(),
  loja_id uuid references public.lojas(id) on delete cascade,
  pedido_id uuid,
  ship_id text,
  operacao text not null,
  ok boolean not null,
  status_http integer,
  duracao_ms integer not null,
  erro text
);
create index if not exists idx_ifood_shipping_op_criado on public.ifood_shipping_operacoes (criado_em desc);
create index if not exists idx_ifood_shipping_op_loja on public.ifood_shipping_operacoes (loja_id, criado_em desc);
alter table public.ifood_shipping_operacoes enable row level security;
create policy "ifood_shipping_operacoes: super admin ou admin da loja le" on public.ifood_shipping_operacoes
  for select using (is_super_admin() or (loja_id is not null and is_admin_da_loja(loja_id)));

-- ===== 2026-12-30: compras, fornecedores e lançamentos (aplicada em 23/12/2026) =====
-- Compras e fornecedores + contas a pagar/receber (despesas e receitas lançadas à mão). Só acrescenta.
-- O saldo de estoque/ingrediente só muda por compra_receber, que grava o movimento auditável.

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

-- 2026-12-31
alter table public.produtos
  add column estacao text check (char_length(estacao) between 1 and 30),
  add column receita_rende integer check (receita_rende between 1 and 1000);

-- Confirmar entrega e registrar problema pelo link do entregador (só service_role). Aplicada em 23/12/2026.
create table public.entrega_ocorrencias (
  id bigint generated always as identity primary key,
  pedido_id uuid not null references public.pedidos(id) on delete cascade,
  motivo text not null check (motivo in ('ausente', 'endereco', 'impossivel', 'devolucao')),
  criado_em timestamptz not null default now(),
  unique (pedido_id, motivo)
);
alter table public.entrega_ocorrencias enable row level security;
revoke all on public.entrega_ocorrencias from anon, authenticated;
grant select on public.entrega_ocorrencias to authenticated;
create policy "entrega_ocorrencias: admin da loja le"
  on public.entrega_ocorrencias for select to authenticated
  using (exists (select 1 from public.pedidos p where p.id = pedido_id and public.is_admin_da_loja(p.loja_id)));

create function public.entregar_pedido_por_link(p_pedido uuid)
returns text language plpgsql security definer set search_path = public as $$
declare
  p pedidos%rowtype;
begin
  select * into p from pedidos where id = p_pedido for update;
  if p.id is null or p.tipo_entrega <> 'entrega' then return 'indisponivel'; end if;
  -- pedido do iFood/99 se conclui pelo canal, nunca pelo link
  if coalesce(p.origem, 'proprio') <> 'proprio' then return 'indisponivel'; end if;
  if p.status = 'retirado' and p.entrega_status = 'entregue' then return 'ja_entregue'; end if;
  if p.status <> 'finalizado' or p.entrega_status is distinct from 'a_caminho' then return 'indisponivel'; end if;
  -- entregador do iFood chamado: quem conclui é o iFood
  if coalesce(p.entrega_dados->'ifood'->>'estado', '') not in ('', 'cancelada', 'falhou') then return 'indisponivel'; end if;
  update pedidos set status = 'retirado', entrega_status = 'entregue', atualizado_em = now() where id = p_pedido;
  return 'ok';
end;
$$;
revoke all on function public.entregar_pedido_por_link(uuid) from public, anon, authenticated;
grant execute on function public.entregar_pedido_por_link(uuid) to service_role;

create function public.registrar_ocorrencia_entrega(p_pedido uuid, p_motivo text)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  perform 1 from pedidos where id = p_pedido and tipo_entrega = 'entrega' and status = 'finalizado' and entrega_status = 'a_caminho' for share;
  if not found then return false; end if;
  insert into entrega_ocorrencias (pedido_id, motivo) values (p_pedido, p_motivo)
  on conflict (pedido_id, motivo) do update set criado_em = now();
  return true;
end;
$$;
revoke all on function public.registrar_ocorrencia_entrega(uuid, text) from public, anon, authenticated;
grant execute on function public.registrar_ocorrencia_entrega(uuid, text) to service_role;

-- Sorteios entre clientes. A lista de participantes fica congelada junto com o ganhador.
create table sorteios (
  id uuid primary key default gen_random_uuid(),
  loja_id uuid not null references lojas(id) on delete cascade,
  chave uuid not null,
  premio text not null check (char_length(premio) between 2 and 120),
  inicio date not null,
  fim date not null check (fim >= inicio),
  regras jsonb not null,
  autorizacao text,
  participantes jsonb not null,
  total_chances integer not null check (total_chances > 0),
  numero_sorteado integer not null check (numero_sorteado between 1 and total_chances),
  ganhador_id uuid not null,
  ganhador_nome text not null,
  ganhador_celular text,
  entregue_em timestamptz,
  criado_por uuid,
  criado_em timestamptz not null default now(),
  unique (loja_id, chave)
);
create index sorteios_loja on sorteios (loja_id, criado_em desc);
alter table sorteios enable row level security;
create policy sorteios_admin_le on sorteios for select to authenticated using (is_admin_da_loja(loja_id));
-- escrita só pelo servidor (service_role): o painel não altera ganhador nem lista
revoke all on sorteios from anon, authenticated;
grant select on sorteios to authenticated;
grant all on sorteios to service_role;

-- Avaliação do pedido pelo próprio cliente. Uma por pedido retirado.
create table avaliacoes (
  id uuid primary key default gen_random_uuid(),
  loja_id uuid not null references lojas(id) on delete cascade,
  pedido_id uuid not null unique references pedidos(id) on delete cascade,
  cliente_id uuid not null,
  nota smallint not null check (nota between 1 and 5),
  comentario text check (char_length(comentario) <= 500),
  comentario_oculto boolean not null default false,
  criado_em timestamptz not null default now()
);
create index avaliacoes_loja on avaliacoes (loja_id, criado_em desc);
alter table avaliacoes enable row level security;
create policy avaliacoes_le on avaliacoes for select to authenticated
  using (cliente_id = auth.uid() or is_admin_da_loja(loja_id));
-- escrita só pelas funções abaixo
revoke all on avaliacoes from anon, authenticated;
grant select on avaliacoes to authenticated;
grant all on avaliacoes to service_role;

create function avaliar_pedido(p_pedido_id uuid, p_nota int, p_comentario text default null)
returns void language plpgsql security definer set search_path = public as $$
declare p record;
begin
  select loja_id, cliente_id, status into p from pedidos where id = p_pedido_id;
  if p.cliente_id is null or p.cliente_id is distinct from auth.uid() then
    raise exception 'pedido_nao_encontrado';
  end if;
  if p.status <> 'retirado' then raise exception 'pedido_nao_concluido'; end if;
  if p_nota is null or p_nota < 1 or p_nota > 5 then raise exception 'nota_invalida'; end if;
  insert into avaliacoes (loja_id, pedido_id, cliente_id, nota, comentario)
  values (p.loja_id, p_pedido_id, p.cliente_id, p_nota, nullif(left(btrim(p_comentario), 500), ''))
  on conflict (pedido_id) do nothing;
end $$;

-- A loja esconde o texto ofensivo; a nota continua contando na média.
create function avaliacao_ocultar(p_id uuid, p_oculto boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  update avaliacoes set comentario_oculto = p_oculto where id = p_id and is_admin_da_loja(loja_id);
  if not found then raise exception 'avaliacao_nao_encontrada'; end if;
end $$;

-- Vitrine pública: só média, quantidade, primeiro nome, nota, texto e data.
create function avaliacoes_publicas(p_loja_id uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'total', (select count(*) from avaliacoes where loja_id = p_loja_id),
    'media', (select round(avg(nota), 1) from avaliacoes where loja_id = p_loja_id),
    'itens', coalesce((
      select jsonb_agg(x order by x.criado_em desc) from (
        select a.nota, case when a.comentario_oculto then null else a.comentario end as comentario,
               coalesce(split_part(btrim(f.nome), ' ', 1), 'Cliente') as nome, a.criado_em
        from avaliacoes a left join perfis f on f.id = a.cliente_id
        where a.loja_id = p_loja_id
        order by a.criado_em desc limit 30
      ) x), '[]'::jsonb))
$$;

revoke all on function avaliar_pedido(uuid, int, text), avaliacao_ocultar(uuid, boolean), avaliacoes_publicas(uuid) from public, anon, authenticated;
grant execute on function avaliar_pedido(uuid, int, text), avaliacao_ocultar(uuid, boolean) to authenticated;
grant execute on function avaliacoes_publicas(uuid) to anon, authenticated;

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

-- 2027-01-02 caixa e fiado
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

-- Fiscal: emissão de NFC-e pelo Focus NFe. Aditiva.
-- O que identifica a empresa no Focus e os segredos ficam em fiscal_empresas, SÓ service_role:
-- loja_fiscal é gravável pelo admin da loja direto do navegador.
create table fiscal_empresas (
  loja_id uuid primary key references lojas(id) on delete cascade,
  cnpj text not null unique check (cnpj ~ '^[0-9]{14}$'), -- uma empresa do Focus por loja
  focus_empresa_id text,
  token_homologacao text,
  token_producao text,
  csc_producao text,
  id_token_producao text,
  csc_homologacao text,
  id_token_homologacao text,
  certificado_validade date,
  atualizado_em timestamptz not null default now()
);
alter table fiscal_empresas enable row level security;
revoke all on fiscal_empresas from anon, authenticated;
grant all on fiscal_empresas to service_role;

-- padrão usado quando o produto não tem valor próprio; nada é pré-preenchido
alter table loja_fiscal
  add column padrao_cfop text check (padrao_cfop is null or padrao_cfop ~ '^[0-9]{4}$'),
  add column padrao_origem text check (padrao_origem is null or padrao_origem ~ '^[0-8]$'),
  add column padrao_situacao text check (padrao_situacao is null or padrao_situacao ~ '^[0-9]{2,3}$'),
  add column padrao_unidade text check (padrao_unidade is null or char_length(padrao_unidade) between 1 and 6),
  add column padrao_pis text check (padrao_pis is null or padrao_pis ~ '^[0-9]{2}$'),
  add column padrao_cofins text check (padrao_cofins is null or padrao_cofins ~ '^[0-9]{2}$');

alter table produtos
  add column pis_situacao text check (pis_situacao is null or pis_situacao ~ '^[0-9]{2}$'),
  add column cofins_situacao text check (cofins_situacao is null or cofins_situacao ~ '^[0-9]{2}$'),
  add column cest text check (cest is null or cest ~ '^[0-9]{7}$');

create table notas_fiscais (
  id uuid primary key default gen_random_uuid(),
  loja_id uuid not null references lojas(id) on delete cascade,
  pedido_id uuid not null references pedidos(id) on delete restrict, -- nota não some com o pedido
  ambiente text not null check (ambiente in ('homologacao', 'producao')),
  referencia text not null,
  status text not null default 'pendente' check (status in ('pendente', 'processando', 'autorizada', 'rejeitada', 'cancelada')),
  numero text,
  serie text,
  chave text,
  caminho_xml text,
  caminho_danfe text,
  motivo_rejeicao text,
  total numeric(12,2),
  autorizada_em timestamptz,
  cancelada_em timestamptz,
  criado_em timestamptz not null default now(),
  unique (loja_id, referencia)
);
-- uma nota viva por pedido e ambiente: barra clique duplo e duas abas
create unique index notas_fiscais_uma_viva on notas_fiscais (pedido_id, ambiente) where status in ('pendente', 'processando', 'autorizada');
create index notas_fiscais_loja on notas_fiscais (loja_id, criado_em desc);

create table notas_fiscais_eventos (
  id uuid primary key default gen_random_uuid(),
  loja_id uuid not null references lojas(id) on delete cascade,
  nota_id uuid not null references notas_fiscais(id) on delete cascade,
  tipo text not null check (tipo in ('emissao', 'consulta', 'cancelamento', 'erro')),
  payload jsonb,
  criado_em timestamptz not null default now()
);
create index notas_fiscais_eventos_nota on notas_fiscais_eventos (nota_id);

alter table notas_fiscais enable row level security;
alter table notas_fiscais_eventos enable row level security;
create policy notas_fiscais_le on notas_fiscais for select to authenticated using (is_admin_da_loja(loja_id));
create policy notas_eventos_le on notas_fiscais_eventos for select to authenticated using (is_admin_da_loja(loja_id));
revoke all on notas_fiscais, notas_fiscais_eventos from anon, authenticated;
grant select on notas_fiscais, notas_fiscais_eventos to authenticated;
grant all on notas_fiscais, notas_fiscais_eventos to service_role;

-- ===== 2027-01-04_cancelamento_estorno.sql (aplicada 25/12/2026) =====
-- Cancelamento de pedido do site:
-- 1) pedido nunca pago que é cancelado não vira transação nem entra no total do cliente;
-- 2) pedido PAGO cancelado fica com estorno pendente até o lojista confirmar (não há devolução automática).
-- Não mexe em _criar_pedido_core.

create or replace function _estoque_marcar_estorno()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'cancelado' and (
       (old.status = 'aguardando_pagamento' and old.estoque_pendente_em is not null)
       or (old.status in ('recebido', 'em_preparo', 'finalizado', 'retirado')
           and new.origem = 'proprio' and new.pagamento_gateway = 'mercado_pago' and new.valor_total > 0)
     ) then
    new.estorno_pendente_em := coalesce(new.estorno_pendente_em, now());
    -- pedido já pago tem a transação: o gatilho que a atualiza não mexe no estorno
    update transacoes set estorno_status = 'pendente', atualizado_em = now()
      where pedido_id = new.id and estorno_status is distinct from 'feito';
  end if;
  return new;
end $$;
revoke all on function _estoque_marcar_estorno() from public, anon, authenticated;

create or replace function sincroniza_cliente_e_transacao_pedido()
returns trigger language plpgsql security definer set search_path to 'public' as $$
begin
  if new.origem <> 'proprio' or new.cliente_id is null then
    return new;
  end if;

  if new.status = 'aguardando_pagamento' then
    return new;
  end if;

  if new.status = 'cancelado' and tg_op = 'UPDATE' and (
       (old.status = 'aguardando_pagamento' and old.estoque_pendente_em is null)
       or (old.status = 'cancelado' and not exists (select 1 from transacoes where pedido_id = new.id))
     ) then
    return new;
  end if;

  insert into transacoes (pedido_id, loja_id, cliente_id, valor, gateway, metodo, status)
  values (new.id, new.loja_id, new.cliente_id, new.valor_total, new.pagamento_gateway, new.pagamento_metodo, new.status)
  on conflict (pedido_id) do update
    set valor = excluded.valor,
        gateway = excluded.gateway,
        metodo = excluded.metodo,
        status = excluded.status,
        atualizado_em = now();

  insert into clientes_loja (loja_id, cliente_id, pedidos, total_gasto, primeiro_pedido_em, ultimo_pedido_em)
  values (new.loja_id, new.cliente_id, 1, new.valor_total, new.criado_em, new.criado_em)
  on conflict (loja_id, cliente_id) do update
    set pedidos = (
          select count(*) from pedidos p
          where p.loja_id = new.loja_id and p.cliente_id = new.cliente_id and p.status <> 'aguardando_pagamento'
            and (p.status <> 'cancelado' or exists (select 1 from transacoes t where t.pedido_id = p.id))
        ),
        total_gasto = (
          select coalesce(sum(p.valor_total), 0) from pedidos p
          where p.loja_id = new.loja_id and p.cliente_id = new.cliente_id and p.status <> 'aguardando_pagamento'
            and (p.status <> 'cancelado' or exists (select 1 from transacoes t where t.pedido_id = p.id))
        ),
        ultimo_pedido_em = greatest(clientes_loja.ultimo_pedido_em, new.criado_em),
        atualizado_em = now();

  return new;
end $$;

-- ===== 2027-01-04_ingrediente_remover_produto_removido.sql (aplicada 25/12/2026) =====
-- Ingrediente ficava preso quando o produto que o usava na ficha era removido (ativo = false).
-- Linhas de ficha de produto removido deixam de bloquear e são apagadas junto. Rascunho continua bloqueando.
-- O histórico de pedidos não muda (usa a cópia em pedido_item_insumos). Rollback ao lado.
create or replace function ingrediente_remover(p_id uuid) returns void
language plpgsql security definer set search_path to 'public' as $$
declare v_loja uuid;
begin
  select loja_id into v_loja from ingredientes where id = p_id and ativo for update;
  if v_loja is null or not coalesce(is_admin_da_loja(v_loja), false) then raise exception 'Ingrediente não encontrado.'; end if;
  if exists (
    select 1 from ficha_linhas l join produtos p on p.id = l.produto_id
    where l.ingrediente_id = p_id and (p.ativo or p.rascunho)
  ) then
    raise exception 'Este ingrediente está em uma ficha técnica. Tire-o das fichas antes de remover.';
  end if;
  if _insumo_reservado(p_id) > 0 then raise exception 'Há pedidos aguardando pagamento com este ingrediente.'; end if;
  delete from ficha_linhas where ingrediente_id = p_id;
  update ingredientes set ativo = false where id = p_id;
end $$;

-- ===== 2027-01-05_balcao_desconto.sql (aplicada 25/12/2026) =====
-- Caixa: desconto em valor ou percentual na venda de balcão, calculado e registrado no banco (origem_dados.desconto).
-- Troca a assinatura de balcao_vender (parâmetros novos com padrão): chamadas antigas continuam valendo.
-- Depende de 2027-01-02_caixa_fiado.sql.

drop function balcao_vender(uuid,uuid,jsonb,jsonb,numeric,text,uuid,boolean,numeric);

create function balcao_vender(p_loja_id uuid, p_chave uuid, p_itens jsonb, p_pagamentos jsonb, p_total numeric,
  p_nome text default null, p_cliente_fiado uuid default null, p_entregue boolean default false, p_recebido numeric default null,
  p_desconto_tipo text default null, p_desconto numeric default null)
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
  v_subtotal numeric(10,2); v_desc numeric(10,2) := 0;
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

  -- desconto sobre os itens: o valor sai daqui, nunca da tela
  v_subtotal := v_total;
  if coalesce(p_desconto, 0) <> 0 then
    if p_desconto_tipo is null or p_desconto_tipo not in ('valor','percentual') or p_desconto < 0 or (p_desconto_tipo = 'percentual' and p_desconto > 100) then
      raise exception 'Desconto inválido.';
    end if;
    if p_desconto_tipo = 'percentual' then
      v_desc := round(v_total * round(p_desconto, 2) / 100, 2);
    else
      if round(p_desconto, 2) >= v_total then raise exception 'O desconto precisa ser menor que o total dos itens.'; end if;
      v_desc := round(p_desconto, 2);
    end if;
    if v_desc >= v_total then raise exception 'O desconto precisa ser menor que o total dos itens.'; end if;
    v_total := v_total - v_desc;
  end if;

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
    origem_dados = jsonb_build_object('troco', v_troco, 'pagamentos', p_pagamentos)
      || case when v_desc > 0 then jsonb_build_object('desconto', jsonb_build_object('tipo', p_desconto_tipo, 'informado', round(p_desconto, 2), 'valor', v_desc, 'subtotal', v_subtotal, 'por', auth.uid())) else '{}'::jsonb end
    where id = v_pedido_id;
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

revoke all on function balcao_vender(uuid,uuid,jsonb,jsonb,numeric,text,uuid,boolean,numeric,text,numeric) from public, anon, authenticated;
grant execute on function balcao_vender(uuid,uuid,jsonb,jsonb,numeric,text,uuid,boolean,numeric,text,numeric) to authenticated;

notify pgrst, 'reload schema';

-- ===== 2027-01-05_loja_midia.sql (aplicada 25/12/2026) =====
-- Capa e logo da loja (URL pública do bucket produtos-imagens, prefixo <loja_id>/).
-- loja_config já tem leitura pública e escrita só do admin da loja.
alter table loja_config add column logo_url text, add column capa_url text;

-- ===== 2027-01-06_balcao_entrega.sql (aplicada 25/12/2026) =====
-- Caixa: pedido por telefone com entrega (taxa conferida pela regra da loja) e pagamento na entrega.
-- Continua origem 'balcao' (estoque, ingredientes e cancelamento do balcão valem iguais).
-- Depende de 2027-01-05_balcao_desconto.sql (que depende de 2027-01-02) e de 2026-12-21_frete_margem (_entrega_faixa).

drop function balcao_vender(uuid,uuid,jsonb,jsonb,numeric,text,uuid,boolean,numeric,text,numeric);

create function balcao_vender(p_loja_id uuid, p_chave uuid, p_itens jsonb, p_pagamentos jsonb, p_total numeric,
  p_nome text default null, p_cliente_fiado uuid default null, p_entregue boolean default false, p_recebido numeric default null,
  p_desconto_tipo text default null, p_desconto numeric default null,
  p_entrega jsonb default null, p_taxa numeric default null, p_distancia numeric default null, p_telefone text default null, p_pagar_na_entrega boolean default false)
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
  v_subtotal numeric(10,2); v_desc numeric(10,2) := 0;
  v_cfg record; v_faixa jsonb; v_taxa numeric(10,2) := 0; v_tel text := left(trim(coalesce(p_telefone, '')), 30);
begin
  if p_chave is null then raise exception 'Venda sem identificação. Recarregue a tela.'; end if;
  -- clique repetido: devolve a venda já feita
  select id, valor_total, origem_dados into v_antiga from pedidos where balcao_chave = p_chave and loja_id = p_loja_id;
  if found then
    return jsonb_build_object('id', v_antiga.id, 'total', v_antiga.valor_total, 'troco', coalesce((v_antiga.origem_dados->>'troco')::numeric, 0), 'repetida', true);
  end if;
  if jsonb_typeof(p_itens) <> 'array' or jsonb_array_length(p_itens) = 0 then raise exception 'Adicione ao menos um item.'; end if;

  -- pedido por telefone com entrega: a taxa tem que ser a da regra da loja para a distância
  if p_entrega is not null then
    if jsonb_typeof(p_entrega) <> 'object' or coalesce(trim(p_entrega->>'logradouro'), '') = '' or coalesce(trim(p_entrega->>'numero'), '') = ''
       or coalesce(trim(p_entrega->>'cidade'), '') = '' or coalesce(trim(p_entrega->>'uf'), '') = '' or coalesce(trim(p_entrega->>'cep'), '') = '' then
      raise exception 'Complete o endereço da entrega.';
    end if;
    if coalesce(trim(p_nome), '') = '' then raise exception 'Informe o nome de quem pediu.'; end if;
    if length(regexp_replace(v_tel, '[^0-9]', '', 'g')) < 8 then raise exception 'Informe o telefone de quem pediu.'; end if;
    if p_entregue then raise exception 'Pedido com entrega não sai como já entregue.'; end if;
    select entrega_ativa, faixas_entrega, raio_max_km, entrega_acrescimo_min into v_cfg from loja_config where loja_id = p_loja_id for share;
    if not found or not coalesce(v_cfg.entrega_ativa, false) then raise exception 'Esta loja não faz entrega no momento.'; end if;
    v_faixa := _entrega_faixa(v_cfg.faixas_entrega, p_distancia);
    if p_distancia is null or v_faixa is null or p_distancia > coalesce(v_cfg.raio_max_km, p_distancia)
       or (v_faixa->>'taxa')::numeric is distinct from round(coalesce(p_taxa, -1), 2) then
      raise exception 'A taxa de entrega mudou ou o endereço está fora da área. Calcule de novo.';
    end if;
    v_taxa := (v_faixa->>'taxa')::numeric;
  elsif p_pagar_na_entrega then
    raise exception 'Pagar na entrega só vale para pedido com entrega.';
  end if;

  insert into pedidos (cliente_id, status, valor_total, pagamento_gateway, loja_id, tipo_entrega, origem, cliente_nome_externo, balcao_chave,
    cliente_celular_externo, endereco_entrega, distancia_km, taxa_entrega, entrega_status)
  values (null, 'aguardando_pagamento', 0, 'balcao', p_loja_id, case when p_entrega is null then 'retirada' else 'entrega' end, 'balcao', coalesce(nullif(left(trim(coalesce(p_nome, '')), 80), ''), 'Balcão'), p_chave,
    nullif(v_tel, ''), p_entrega, case when p_entrega is not null then p_distancia end, v_taxa, case when p_entrega is not null then 'aguardando_despacho' end)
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

  -- desconto sobre os itens: o valor sai daqui, nunca da tela
  v_subtotal := v_total;
  if coalesce(p_desconto, 0) <> 0 then
    if p_desconto_tipo is null or p_desconto_tipo not in ('valor','percentual') or p_desconto < 0 or (p_desconto_tipo = 'percentual' and p_desconto > 100) then
      raise exception 'Desconto inválido.';
    end if;
    if p_desconto_tipo = 'percentual' then
      v_desc := round(v_total * round(p_desconto, 2) / 100, 2);
    else
      if round(p_desconto, 2) >= v_total then raise exception 'O desconto precisa ser menor que o total dos itens.'; end if;
      v_desc := round(p_desconto, 2);
    end if;
    if v_desc >= v_total then raise exception 'O desconto precisa ser menor que o total dos itens.'; end if;
    v_total := v_total - v_desc;
  end if;

  -- o desconto é só dos itens; a taxa entra depois
  v_total := v_total + v_taxa;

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
  if p_pagar_na_entrega and v_fiado > 0 then raise exception 'Fiado não é cobrado na entrega.'; end if;
  if v_fiado > 0 and not exists (select 1 from clientes_manuais where id = p_cliente_fiado and loja_id = p_loja_id) then
    raise exception 'Escolha o cliente do fiado.';
  end if;
  if v_dinheiro > 0 and p_recebido is not null then
    if round(p_recebido, 2) < v_dinheiro then raise exception 'O valor recebido é menor que o cobrado em dinheiro.'; end if;
    v_troco := round(p_recebido, 2) - v_dinheiro;
  end if;

  select tempo_preparo_minutos into v_prep from loja_config where loja_id = p_loja_id;
  update pedidos set valor_total = v_total, pagamento_metodo = v_metodo,
    origem_dados = jsonb_build_object('troco', v_troco, 'pagamentos', p_pagamentos)
      || case when v_desc > 0 then jsonb_build_object('desconto', jsonb_build_object('tipo', p_desconto_tipo, 'informado', round(p_desconto, 2), 'valor', v_desc, 'subtotal', v_subtotal, 'por', auth.uid())) else '{}'::jsonb end
      || case when p_pagar_na_entrega then jsonb_build_object('a_receber', true) else '{}'::jsonb end
    where id = v_pedido_id;
  -- o gatilho de status baixa o estoque
  update pedidos set status = case when p_entregue then 'retirado' else 'em_preparo' end,
    pronto_estimado_em = case when p_entregue then null else now() + make_interval(mins => coalesce(v_prep, 20) + coalesce((select entrega_acrescimo_min from loja_config where loja_id = p_loja_id and p_entrega is not null), 0)) end,
    atualizado_em = now() where id = v_pedido_id;

  insert into caixa_movimentos (loja_id, sessao_id, tipo, forma, valor, pedido_id, criado_por)
  select p_loja_id, s, 'venda', x->>'forma', round((x->>'valor')::numeric, 2), v_pedido_id, auth.uid()
  from jsonb_array_elements(p_pagamentos) x where x->>'forma' <> 'fiado' and not coalesce(p_pagar_na_entrega, false);
  if v_fiado > 0 then
    insert into fiado_lancamentos (loja_id, cliente_id, pedido_id, valor) values (p_loja_id, p_cliente_fiado, v_pedido_id, v_fiado);
  end if;
  return jsonb_build_object('id', v_pedido_id, 'total', v_total, 'troco', v_troco);
end $$;

revoke all on function balcao_vender(uuid,uuid,jsonb,jsonb,numeric,text,uuid,boolean,numeric,text,numeric,jsonb,numeric,numeric,text,boolean) from public, anon, authenticated;
grant execute on function balcao_vender(uuid,uuid,jsonb,jsonb,numeric,text,uuid,boolean,numeric,text,numeric,jsonb,numeric,numeric,text,boolean) to authenticated;

-- dinheiro do pedido "paga na entrega": entra no caixa aberto quando o entregador volta
create function balcao_receber(p_pedido_id uuid) returns void language plpgsql security definer set search_path = public as $$
declare v record; s uuid;
begin
  select loja_id, status, origem_dados into v from pedidos where id = p_pedido_id and origem = 'balcao' for update;
  if not found or not coalesce(is_admin_da_loja(v.loja_id), false) then raise exception 'Venda não encontrada.'; end if;
  if v.status = 'cancelado' then raise exception 'Esta venda foi cancelada.'; end if;
  if not coalesce((v.origem_dados->>'a_receber')::boolean, false) then return; end if;
  s := _caixa_aberto(v.loja_id);
  insert into caixa_movimentos (loja_id, sessao_id, tipo, forma, valor, pedido_id, criado_por)
  select v.loja_id, s, 'venda', x->>'forma', round((x->>'valor')::numeric, 2), p_pedido_id, auth.uid()
  from jsonb_array_elements(v.origem_dados->'pagamentos') x;
  update pedidos set origem_dados = origem_dados || jsonb_build_object('a_receber', false), atualizado_em = now() where id = p_pedido_id;
end $$;
revoke all on function balcao_receber(uuid) from public, anon, authenticated;
grant execute on function balcao_receber(uuid) to authenticated;

notify pgrst, 'reload schema';

-- ===== 2027-01-06_cupom_codigo.sql (aplicada 25/12/2026) =====
-- Cupom com código criado pelo lojista. Depende de 2027-01-01_cupom_fidelidade (pedidos.cupom_desconto, _cupom_livre, cupom_soltar).
-- O desconto entra DEPOIS de o pedido ser criado, como em cupom_aplicar. _criar_pedido_core não muda.
create table cupom_codigos (
  id uuid primary key default gen_random_uuid(),
  loja_id uuid not null references lojas(id) on delete cascade,
  codigo text not null check (codigo ~ '^[A-Z0-9]{3,20}$'),
  tipo text not null check (tipo in ('valor', 'percentual')),
  valor numeric(10,2) not null check (valor > 0 and valor <= 500),
  minimo_produtos numeric(10,2) not null default 0 check (minimo_produtos >= 0),
  expira_em timestamptz not null,
  limite_total int check (limite_total > 0),
  limite_por_cliente int not null default 1 check (limite_por_cliente between 1 and 100),
  ativo boolean not null default true,
  criado_em timestamptz not null default now(),
  unique (loja_id, codigo),
  check (tipo = 'valor' or (valor = trunc(valor) and valor <= 90))
);
-- um uso por pedido; só conta enquanto o pedido segura o desconto
create table cupom_codigo_usos (
  pedido_id uuid primary key references pedidos(id) on delete cascade,
  codigo_id uuid not null references cupom_codigos(id) on delete cascade,
  cliente_id uuid not null,
  criado_em timestamptz not null default now()
);
create index cupom_codigo_usos_codigo on cupom_codigo_usos (codigo_id, cliente_id);

alter table cupom_codigos enable row level security;
alter table cupom_codigo_usos enable row level security;
create policy cupom_codigos_admin on cupom_codigos for all to authenticated
  using (is_admin_da_loja(loja_id)) with check (is_admin_da_loja(loja_id));
create policy cupom_codigo_usos_admin on cupom_codigo_usos for select to authenticated
  using (exists (select 1 from cupom_codigos c where c.id = codigo_id and is_admin_da_loja(c.loja_id)));
revoke all on cupom_codigos, cupom_codigo_usos from anon, authenticated;
-- sem delete: desativar mantém o histórico
grant select, insert, update on cupom_codigos to authenticated;
grant select on cupom_codigo_usos to authenticated;
grant all on cupom_codigos, cupom_codigo_usos to service_role;

-- null = pode usar; senão o motivo, em texto para o cliente
create function _cupom_codigo_recusa(c cupom_codigos, p_cliente_id uuid) returns text
language plpgsql stable security definer set search_path = public as $$
declare v_total int; v_cliente int;
begin
  if c.id is null or not c.ativo then return 'Cupom não encontrado.'; end if;
  if c.expira_em <= now() then return 'Este cupom venceu.'; end if;
  select count(*), count(*) filter (where u.cliente_id = p_cliente_id) into v_total, v_cliente
    from cupom_codigo_usos u join pedidos p on p.id = u.pedido_id
    where u.codigo_id = c.id and p.cupom_desconto > 0 and not _cupom_livre(u.pedido_id);
  if v_cliente >= c.limite_por_cliente then return 'Você já usou este cupom.'; end if;
  if v_total >= c.limite_total then return 'Este cupom esgotou.'; end if;
  return null;
end $$;

create function cupom_codigo_consultar(p_loja_id uuid, p_codigo text, p_cliente_id uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare c cupom_codigos%rowtype; v_recusa text;
begin
  select * into c from cupom_codigos where loja_id = p_loja_id and codigo = upper(trim(p_codigo));
  v_recusa := _cupom_codigo_recusa(c, p_cliente_id);
  if v_recusa is not null then return jsonb_build_object('erro', v_recusa); end if;
  return jsonb_build_object('id', c.id, 'codigo', c.codigo, 'tipo', c.tipo, 'valor', c.valor, 'minimo', c.minimo_produtos, 'expira_em', c.expira_em);
end $$;

-- devolve o desconto aplicado (0 = não aplicou). Mesmas regras de cupom_aplicar: um cupom por pedido,
-- só itens a preço cheio, nunca no frete e sobra ao menos R$ 1.
create function cupom_codigo_aplicar(p_pedido_id uuid, p_codigo text) returns numeric
language plpgsql security definer set search_path = public as $$
declare p record; c cupom_codigos%rowtype; v_base numeric(10,2); v_desc numeric(10,2); v_velho uuid;
begin
  select loja_id, cliente_id, valor_total, cupom_desconto, status into p from pedidos where id = p_pedido_id for update;
  if not found or p.cliente_id is null or p.status <> 'aguardando_pagamento' or p.cupom_desconto > 0 then return 0; end if;
  -- a trava do código serializa a contagem dos limites
  select * into c from cupom_codigos where loja_id = p.loja_id and codigo = upper(trim(p_codigo)) for update;
  if not found or _cupom_codigo_recusa(c, p.cliente_id) is not null then return 0; end if;
  select coalesce(sum(preco_no_momento * quantidade), 0) into v_base from pedido_itens
    where pedido_id = p_pedido_id and preco_no_momento >= coalesce(preco_original, preco_no_momento);
  if v_base < c.minimo_produtos then return 0; end if;
  v_desc := least(case when c.tipo = 'valor' then c.valor else round(v_base * c.valor / 100, 2) end, v_base, p.valor_total - 1);
  if v_desc <= 0 then return 0; end if;
  -- pagamento abandonado que liberou o uso volta ao valor cheio, como no cupom de fidelidade
  for v_velho in select u.pedido_id from cupom_codigo_usos u where u.codigo_id = c.id and u.pedido_id <> p_pedido_id and _cupom_livre(u.pedido_id) loop
    perform cupom_soltar(v_velho);
  end loop;
  -- o pedido antigo pode ter sido pago no meio do caminho: aí ele não solta e o limite vale
  if _cupom_codigo_recusa(c, p.cliente_id) is not null then return 0; end if;
  insert into cupom_codigo_usos (pedido_id, codigo_id, cliente_id) values (p_pedido_id, c.id, p.cliente_id)
    on conflict (pedido_id) do update set codigo_id = excluded.codigo_id, criado_em = now();
  update pedidos set valor_total = valor_total - v_desc, cupom_desconto = v_desc where id = p_pedido_id;
  return v_desc;
end $$;

revoke all on function _cupom_codigo_recusa(cupom_codigos, uuid) from public, anon, authenticated;
revoke all on function cupom_codigo_consultar(uuid, text, uuid), cupom_codigo_aplicar(uuid, text) from public, anon, authenticated;
grant execute on function cupom_codigo_consultar(uuid, text, uuid), cupom_codigo_aplicar(uuid, text) to service_role;

-- ===== 2027-01-07_motivo_cancelamento.sql (aplicada 25/12/2026) =====
-- Motivo do cancelamento de pedido do site e do balcão. Tabela à parte: o cliente lê `pedidos`.
-- Não mexe nas funções de status; o painel grava depois de cancelar (e funciona sem esta migration).
create table pedido_cancelamentos (
  pedido_id uuid primary key references pedidos(id) on delete cascade,
  loja_id uuid not null references lojas(id) on delete cascade,
  motivo text not null,
  criado_em timestamptz not null default now(),
  criado_por uuid
);
create index idx_pedido_cancelamentos_loja on pedido_cancelamentos (loja_id);
alter table pedido_cancelamentos enable row level security;
create policy pedido_cancelamentos_le on pedido_cancelamentos for select to authenticated using (is_admin_da_loja(loja_id));
revoke all on pedido_cancelamentos from anon, authenticated;
grant select on pedido_cancelamentos to authenticated;
grant all on pedido_cancelamentos to service_role;

create function pedido_motivo_cancelamento(p_pedido_id uuid, p_motivo text) returns void language plpgsql security definer set search_path = public as $$
declare v record; m text := left(trim(coalesce(p_motivo, '')), 300);
begin
  select loja_id, status into v from pedidos where id = p_pedido_id;
  if not found or not coalesce(is_admin_da_loja(v.loja_id), false) then raise exception 'Pedido não encontrado.'; end if;
  if v.status <> 'cancelado' then raise exception 'O pedido não está cancelado.'; end if;
  if m = '' then raise exception 'Informe o motivo.'; end if;
  insert into pedido_cancelamentos (pedido_id, loja_id, motivo, criado_por) values (p_pedido_id, v.loja_id, m, auth.uid())
  on conflict (pedido_id) do nothing;
end $$;
revoke all on function pedido_motivo_cancelamento(uuid, text) from public, anon, authenticated;
grant execute on function pedido_motivo_cancelamento(uuid, text) to authenticated;

notify pgrst, 'reload schema';


-- ===== 2027-01-08_numero_pedido (número curto do pedido; vw_pedidos_admin ganha a coluna) =====
alter table pedidos add column numero bigint generated by default as identity (start with 1001);
create index pedidos_loja_numero_idx on pedidos (loja_id, numero);

create or replace view vw_pedidos_admin with (security_invoker = true) as
 SELECT id, cliente_id, status, valor_total, pagamento_gateway, pagamento_metodo, pagamento_referencia, criado_em, atualizado_em,
    loja_id, pronto_estimado_em, origem, origem_pedido_id, origem_codigo, cliente_nome_externo, cliente_celular_externo, origem_dados,
    tipo_entrega, endereco_entrega, distancia_km, taxa_entrega, entrega_status, entrega_dados, pronto_em, saiu_em, concluido_em,
    integracao_id, origem_nome, canal, cupom_desconto, numero
   FROM pedidos
  WHERE status <> 'aguardando_pagamento'::text;


-- ===== 2027-01-09_pedido_sem_conta =====
-- Pedido sem conta: o convidado é um usuário anônimo do Supabase Auth.
-- O celular continua único só entre CONTAS; convidado pode repetir o número (inclusive o de uma conta).
alter table perfis add column convidado boolean not null default false;
alter table perfis drop constraint perfis_celular_key;
create unique index perfis_celular_key on perfis (celular) where not convidado;

create or replace function public.handle_new_user() returns trigger language plpgsql security definer set search_path to 'public' as $function$
begin
  insert into perfis (id, nome, sobrenome, celular, convidado)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'nome', ''),
    coalesce(new.raw_user_meta_data->>'sobrenome', ''),
    coalesce(new.raw_user_meta_data->>'celular', ''),
    coalesce(new.is_anonymous, false)
  );
  return new;
end;
$function$;

-- login por celular nunca cai num convidado
create or replace function public.buscar_email_login(p_identificador text) returns text language plpgsql security definer set search_path to 'public' as $function$
declare
  v_email text;
  v_so_digitos text;
begin
  if p_identificador ~ '^[^@]+@[^@]+\.[^@]+$' then
    return p_identificador;
  end if;

  v_so_digitos := regexp_replace(p_identificador, '\D', '', 'g');

  select u.email into v_email
  from perfis p join auth.users u on u.id = p.id
  where regexp_replace(p.celular, '\D', '', 'g') = v_so_digitos and not p.convidado
  limit 1;

  return v_email;
end;
$function$;


-- ===== 2027-01-10_pagar_na_entrega =====
-- Pagar na entrega ou retirada. Ligado por loja (na_entrega_formas vazio = desligado).
-- O pedido a receber entra na cozinha (ou espera o aceite, em 'recebido') sem contar como venda.
alter table loja_config
  add column na_entrega_formas text[] not null default '{}' check (na_entrega_formas <@ array['dinheiro','debito_entrega','credito_entrega','vr_alelo','va_alelo','vr_pluxee','va_pluxee','ticket']),
  add column na_entrega_aceite boolean not null default true,
  add column na_entrega_valor_max numeric(10,2) check (na_entrega_valor_max > 0);
alter table pedidos
  add column recebimento_pendente boolean not null default false,
  add column pago_em timestamptz,
  add column troco_para numeric(10,2);
alter table pedidos drop constraint pedidos_pagamento_metodo_check;
alter table pedidos add constraint pedidos_pagamento_metodo_check
  check (pagamento_metodo in ('pix','debito','credito','fiado','misto','dinheiro','debito_entrega','credito_entrega','vr_alelo','va_alelo','vr_pluxee','va_pluxee','ticket'));

create or replace function public.sincroniza_cliente_e_transacao_pedido() returns trigger language plpgsql security definer set search_path to 'public' as $function$
begin
  if new.origem <> 'proprio' or new.cliente_id is null then
    return new;
  end if;

  -- a pagar na entrega: ainda não é venda (entra quando a loja registrar o recebimento)
  if new.status = 'aguardando_pagamento' or new.recebimento_pendente then
    return new;
  end if;

  if new.status = 'cancelado' and tg_op = 'UPDATE' and (
       (old.status = 'aguardando_pagamento' and old.estoque_pendente_em is null)
       or (old.status = 'cancelado' and not exists (select 1 from transacoes where pedido_id = new.id))
     ) then
    return new;
  end if;

  insert into transacoes (pedido_id, loja_id, cliente_id, valor, gateway, metodo, status)
  values (new.id, new.loja_id, new.cliente_id, new.valor_total, new.pagamento_gateway, new.pagamento_metodo, new.status)
  on conflict (pedido_id) do update
    set valor = excluded.valor,
        gateway = excluded.gateway,
        metodo = excluded.metodo,
        status = excluded.status,
        atualizado_em = now();

  insert into clientes_loja (loja_id, cliente_id, pedidos, total_gasto, primeiro_pedido_em, ultimo_pedido_em)
  values (new.loja_id, new.cliente_id, 1, new.valor_total, new.criado_em, new.criado_em)
  on conflict (loja_id, cliente_id) do update
    set pedidos = (
          select count(*) from pedidos p
          where p.loja_id = new.loja_id and p.cliente_id = new.cliente_id and p.status <> 'aguardando_pagamento' and not p.recebimento_pendente
            and (p.status <> 'cancelado' or exists (select 1 from transacoes t where t.pedido_id = p.id))
        ),
        total_gasto = (
          select coalesce(sum(p.valor_total), 0) from pedidos p
          where p.loja_id = new.loja_id and p.cliente_id = new.cliente_id and p.status <> 'aguardando_pagamento' and not p.recebimento_pendente
            and (p.status <> 'cancelado' or exists (select 1 from transacoes t where t.pedido_id = p.id))
        ),
        ultimo_pedido_em = greatest(clientes_loja.ultimo_pedido_em, new.criado_em),
        atualizado_em = now();

  return new;
end $function$;
drop trigger trg_sincroniza_cliente_e_transacao on pedidos;
create trigger trg_sincroniza_cliente_e_transacao after insert or update of status, recebimento_pendente on pedidos
  for each row execute function sincroniza_cliente_e_transacao_pedido();

-- vale para qualquer caminho (painel, entregador, integrações)
create function _guarda_recebimento() returns trigger language plpgsql as $$
begin
  if new.status = 'retirado' then
    raise exception 'Registre o recebimento antes de concluir o pedido.';
  end if;
  if old.status = 'recebido' and (new.entrega_status = 'a_caminho' or new.status = 'finalizado') then
    raise exception 'Aceite o pedido antes de avançar.';
  end if;
  return new;
end $$;
create trigger pedidos_guarda_recebimento before update of status, entrega_status on pedidos
  for each row when (old.recebimento_pendente and new.recebimento_pendente) execute function _guarda_recebimento();

-- cancelou depois de receber: estorna no caixa aberto, como a venda do balcão
create trigger pedidos_na_entrega_cancelado after update of status on pedidos
  for each row when (new.pagamento_gateway = 'na_entrega' and new.status = 'cancelado' and old.status is distinct from 'cancelado')
  execute function _balcao_ao_cancelar();

-- recusou antes de preparar: o que foi baixado volta sozinho
create function _na_entrega_recusado() returns trigger language plpgsql security definer set search_path = public as $$
declare r record;
begin
  for r in select distinct produto_id from estoque_movimentos where pedido_id = new.id and tipo = 'venda' loop
    perform estoque_resolver_cancelamento(new.id, r.produto_id, 'retorno');
  end loop;
  perform insumos_resolver_cancelamento(new.id, 'retorno');
  return null;
end $$;
create trigger pedidos_na_entrega_recusado after update of status on pedidos
  for each row when (old.status = 'recebido' and new.status = 'cancelado' and new.recebimento_pendente)
  execute function _na_entrega_recusado();

create function pedido_confirmar_na_entrega(p_id uuid, p_forma text, p_troco numeric default null) returns text
language plpgsql security definer set search_path = public as $$
declare p record; c record; v_cel text; v_status text;
begin
  -- o pedido nasce pelo criar_pedido de sempre (que só conhece gateway online) e vira "na entrega" aqui
  select id, loja_id, cliente_id, valor_total, tipo_entrega into p
    from pedidos where id = p_id and status = 'aguardando_pagamento' and origem = 'proprio'
      and pagamento_referencia is null and estoque_pendente_em is null
    for update;
  if not found then raise exception 'pedido_invalido'; end if;
  select * into c from loja_config where loja_id = p.loja_id;
  if p_forma is null or not (p_forma = any (c.na_entrega_formas)) then raise exception 'forma_indisponivel'; end if;
  if c.na_entrega_valor_max is not null and p.valor_total > c.na_entrega_valor_max then raise exception 'valor_acima'; end if;
  if p_forma <> 'dinheiro' then p_troco := null;
  elsif p_troco is not null and p_troco < p.valor_total then raise exception 'troco_menor'; end if;

  -- um pedido a receber em aberto por celular (há pedido sem conta: o cliente_id não serve)
  select regexp_replace(celular, '\D', '', 'g') into v_cel from perfis where id = p.cliente_id;
  if coalesce(v_cel, '') = '' then raise exception 'sem_celular'; end if;
  perform pg_advisory_xact_lock(hashtextextended(p.loja_id::text || v_cel, 0));
  if exists (
    select 1 from pedidos o join perfis f on f.id = o.cliente_id
    where o.loja_id = p.loja_id and o.recebimento_pendente and o.status not in ('retirado','cancelado')
      and regexp_replace(f.celular, '\D', '', 'g') = v_cel
  ) then raise exception 'pedido_em_aberto'; end if;

  v_status := case when c.na_entrega_aceite then 'recebido' else 'em_preparo' end;
  update pedidos set status = v_status, recebimento_pendente = true, troco_para = p_troco,
    pagamento_gateway = 'na_entrega', pagamento_metodo = p_forma,
    pronto_estimado_em = case when c.na_entrega_aceite then null else now() + make_interval(
      mins => coalesce(c.tempo_preparo_minutos, 20) + case when p.tipo_entrega = 'entrega' then coalesce(c.entrega_acrescimo_min, 0) else 0 end) end,
    atualizado_em = now()
  where id = p_id;
  return v_status;
end $$;

-- false: a forma vai para o caixa, mas o caixa está fechado
create function pedido_registrar_recebimento(p_id uuid, p_forma text) returns boolean
language plpgsql security definer set search_path = public as $$
declare p record; s uuid; v_forma text;
begin
  select loja_id, status, valor_total, recebimento_pendente into p from pedidos where id = p_id for update;
  if not found or not coalesce(is_admin_da_loja(p.loja_id), false) then raise exception 'Acesso negado.'; end if;
  if not p.recebimento_pendente then return true; end if;
  if p.status = 'cancelado' then raise exception 'Este pedido foi cancelado.'; end if;
  if p.status = 'recebido' then raise exception 'Aceite o pedido antes de registrar o recebimento.'; end if;
  if p_forma is null or not (p_forma = any (array['dinheiro','debito_entrega','credito_entrega','vr_alelo','va_alelo','vr_pluxee','va_pluxee','ticket'])) then raise exception 'Forma de pagamento inválida.'; end if;
  update pedidos set recebimento_pendente = false, pago_em = now(), pagamento_metodo = p_forma, atualizado_em = now() where id = p_id;

  -- o caixa só conhece dinheiro e maquininha; vale fica nos relatórios
  v_forma := case p_forma when 'dinheiro' then 'dinheiro' when 'debito_entrega' then 'debito' when 'credito_entrega' then 'credito' end;
  if v_forma is null then return true; end if;
  select id into s from caixa_sessoes where loja_id = p.loja_id and fechado_em is null for update;
  if s is not null then
    insert into caixa_movimentos (loja_id, sessao_id, tipo, forma, valor, pedido_id, criado_por)
    values (p.loja_id, s, 'venda', v_forma, p.valor_total, p_id, auth.uid());
  end if;
  return s is not null;
end $$;

revoke all on function pedido_confirmar_na_entrega(uuid, text, numeric), pedido_registrar_recebimento(uuid, text), _guarda_recebimento(), _na_entrega_recusado() from public, anon, authenticated;
grant execute on function pedido_confirmar_na_entrega(uuid, text, numeric) to service_role;
grant execute on function pedido_registrar_recebimento(uuid, text) to authenticated, service_role;

create or replace view public.vw_pedidos_admin with (security_invoker = true) as
  select id, cliente_id, status, valor_total, pagamento_gateway, pagamento_metodo, pagamento_referencia, criado_em, atualizado_em, loja_id,
    pronto_estimado_em, origem, origem_pedido_id, origem_codigo, cliente_nome_externo, cliente_celular_externo, origem_dados, tipo_entrega,
    endereco_entrega, distancia_km, taxa_entrega, entrega_status, entrega_dados, pronto_em, saiu_em, concluido_em, integracao_id, origem_nome,
    canal, cupom_desconto, numero, recebimento_pendente, troco_para
  from pedidos where status <> 'aguardando_pagamento';

-- ---- 2027-01-12_push_painel.sql ----
-- Aparelhos do painel (lojista) que recebem o aviso de pedido novo. Separada de push_subscriptions:
-- o mesmo aparelho tem um endpoint só, e o lojista passaria a receber as promoções do cliente.

create table public.push_inscricoes_painel (
  id uuid primary key default gen_random_uuid(),
  loja_id uuid not null references public.lojas(id) on delete cascade,
  user_id uuid not null references public.perfis(id) on delete cascade,
  endpoint text not null,
  p256dh text not null,
  auth text not null,
  criado_em timestamptz not null default now(),
  unique (user_id, loja_id, endpoint)
);
create index idx_push_inscricoes_painel_loja on public.push_inscricoes_painel (loja_id);

alter table public.push_inscricoes_painel enable row level security;
revoke all on public.push_inscricoes_painel from anon, authenticated;
grant select, insert, update, delete on public.push_inscricoes_painel to authenticated;
grant all on public.push_inscricoes_painel to service_role;

create policy "painel: ve as proprias" on public.push_inscricoes_painel
  for select using (user_id = auth.uid());
create policy "painel: admin inscreve o proprio aparelho" on public.push_inscricoes_painel
  for insert with check (user_id = auth.uid() and is_admin_da_loja(loja_id));
create policy "painel: admin atualiza o proprio aparelho" on public.push_inscricoes_painel
  for update using (user_id = auth.uid()) with check (user_id = auth.uid() and is_admin_da_loja(loja_id));
-- apagar não exige continuar admin: quem saiu da loja ainda limpa o próprio aparelho
create policy "painel: apaga as proprias" on public.push_inscricoes_painel
  for delete using (user_id = auth.uid());

alter table public.eventos_saude drop constraint if exists eventos_saude_tipo_check;
alter table public.eventos_saude add constraint eventos_saude_tipo_check
  check (tipo in ('cobranca', 'webhook_pagamento', 'ifood_polling', '99food_webhook', 'ifood_shipping', 'push_pedido'));

-- ---- 2027-01-13_aviso_pedido_novo.sql ----
-- O banco avisa a rota /api/push/pedido-novo quando um pedido entra na fila da loja.
-- Segredo: o mesmo do polling do iFood (Vault `cron_secret_ifood` = env CRON_SECRET).
-- Aplicar SÓ depois de publicar a rota.

create or replace function public._avisar_pedido_novo()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_motivo text;
  v_segredo text;
begin
  -- balcão é o próprio lojista lançando
  if new.origem = 'balcao' then return null; end if;

  if tg_op = 'INSERT' then
    if new.status in ('recebido', 'em_preparo') then v_motivo := 'novo'; end if;
  elsif old.estoque_pendente_em is null and new.estoque_pendente_em is not null then
    v_motivo := 'sem_estoque';
  elsif old.status = 'aguardando_pagamento' and old.estoque_pendente_em is null
        and new.status in ('recebido', 'em_preparo') then
    v_motivo := 'novo';
  end if;
  if v_motivo is null then return null; end if;

  -- um aviso que falha nunca pode derrubar o pedido
  begin
    select decrypted_secret into v_segredo from vault.decrypted_secrets where name = 'cron_secret_ifood';
    if v_segredo is null then return null; end if;
    perform net.http_post(
      url := 'https://teifood.com.br/api/push/pedido-novo',
      headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || v_segredo),
      body := jsonb_build_object('pedido_id', new.id, 'motivo', v_motivo),
      timeout_milliseconds := 25000
    );
  exception when others then
    raise warning 'aviso de pedido novo falhou (pedido %): %', new.id, sqlerrm;
  end;
  return null;
end;
$function$;

revoke all on function public._avisar_pedido_novo() from public, anon, authenticated;

drop trigger if exists pedidos_avisar_novo on public.pedidos;
create trigger pedidos_avisar_novo
  after insert or update of status, estoque_pendente_em on public.pedidos
  for each row execute function public._avisar_pedido_novo();


-- 2027-01-14: observação do pedido inteiro (ver migrations-aplicadas/2027-01-14_observacao_pedido.sql,
-- que também acrescenta a coluna em vw_pedidos_admin).
alter table public.pedidos add column if not exists observacao text check (char_length(observacao) <= 300);

-- ID do Pixel da Meta de cada loja (vazio = desligado). Vai pra dentro de um script: só dígitos.
alter table public.loja_config add column if not exists meta_pixel_id text check (meta_pixel_id ~ '^[0-9]{10,20}$');

-- Cupom com código: além de valor e percentual, frete grátis e brinde; só na primeira compra; e aparecer no cardápio.
-- O desconto continua entrando em pedidos.cupom_desconto, depois de o pedido ser criado (ver 2027-01-06).
alter table cupom_codigos
  add column produto_id uuid references produtos(id) on delete cascade,
  add column so_primeira_compra boolean not null default false,
  add column no_cardapio boolean not null default false;
alter table cupom_codigos drop constraint cupom_codigos_tipo_check, drop constraint cupom_codigos_valor_check, drop constraint cupom_codigos_check;
alter table cupom_codigos
  add constraint cupom_codigos_tipo_check check (tipo in ('valor', 'percentual', 'frete', 'brinde')),
  add constraint cupom_codigos_valor_check check (valor >= 0 and valor <= 500 and (tipo not in ('valor', 'percentual') or valor > 0)),
  add constraint cupom_codigos_check check (tipo <> 'percentual' or (valor = trunc(valor) and valor <= 90)),
  add constraint cupom_codigos_brinde_check check ((tipo = 'brinde') = (produto_id is not null));

create or replace function _cupom_codigo_recusa(c cupom_codigos, p_cliente_id uuid) returns text
language plpgsql stable security definer set search_path = public as $$
declare v_total int; v_cliente int;
begin
  if c.id is null or not c.ativo then return 'Cupom não encontrado.'; end if;
  if c.expira_em <= now() then return 'Este cupom venceu.'; end if;
  if c.so_primeira_compra and exists (select 1 from pedidos where loja_id = c.loja_id and cliente_id = p_cliente_id
      and status not in ('cancelado', 'aguardando_pagamento')) then
    return 'Cupom só para a primeira compra.';
  end if;
  select count(*), count(*) filter (where u.cliente_id = p_cliente_id) into v_total, v_cliente
    from cupom_codigo_usos u join pedidos p on p.id = u.pedido_id
    where u.codigo_id = c.id and p.cupom_desconto > 0 and not _cupom_livre(u.pedido_id);
  if v_cliente >= c.limite_por_cliente then return 'Você já usou este cupom.'; end if;
  if v_total >= c.limite_total then return 'Este cupom esgotou.'; end if;
  return null;
end $$;

create or replace function cupom_codigo_consultar(p_loja_id uuid, p_codigo text, p_cliente_id uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare c cupom_codigos%rowtype; v_recusa text;
begin
  select * into c from cupom_codigos where loja_id = p_loja_id and codigo = upper(trim(p_codigo));
  v_recusa := _cupom_codigo_recusa(c, p_cliente_id);
  if v_recusa is not null then return jsonb_build_object('erro', v_recusa); end if;
  return jsonb_build_object('id', c.id, 'codigo', c.codigo, 'tipo', c.tipo, 'valor', c.valor, 'minimo', c.minimo_produtos, 'expira_em', c.expira_em,
    'produto_id', c.produto_id, 'produto', (select nome from produtos where id = c.produto_id));
end $$;

create or replace function cupom_codigo_aplicar(p_pedido_id uuid, p_codigo text) returns numeric
language plpgsql security definer set search_path = public as $$
declare p record; c cupom_codigos%rowtype; v_base numeric(10,2); v_desc numeric(10,2); v_velho uuid;
begin
  select loja_id, cliente_id, valor_total, cupom_desconto, status, tipo_entrega, taxa_entrega into p from pedidos where id = p_pedido_id for update;
  if not found or p.cliente_id is null or p.status <> 'aguardando_pagamento' or p.cupom_desconto > 0 then return 0; end if;
  -- a trava do código serializa a contagem dos limites
  select * into c from cupom_codigos where loja_id = p.loja_id and codigo = upper(trim(p_codigo)) for update;
  if not found or _cupom_codigo_recusa(c, p.cliente_id) is not null then return 0; end if;
  -- frete grátis não mexe no preço dos produtos: o mínimo conta também o que está em promoção
  select coalesce(sum(preco_no_momento * quantidade), 0) into v_base from pedido_itens
    where pedido_id = p_pedido_id and (c.tipo = 'frete' or preco_no_momento >= coalesce(preco_original, preco_no_momento));
  if v_base < c.minimo_produtos then return 0; end if;
  if c.tipo = 'frete' then
    v_desc := case when p.tipo_entrega = 'entrega' then coalesce(p.taxa_entrega, 0) else 0 end;
  elsif c.tipo = 'brinde' then
    select min(preco_no_momento) into v_desc from pedido_itens
      where pedido_id = p_pedido_id and produto_id = c.produto_id and preco_no_momento >= coalesce(preco_original, preco_no_momento);
  else
    v_desc := least(case when c.tipo = 'valor' then c.valor else round(v_base * c.valor / 100, 2) end, v_base);
  end if;
  v_desc := least(coalesce(v_desc, 0), p.valor_total - 1);
  if v_desc <= 0 then return 0; end if;
  -- pagamento abandonado que liberou o uso volta ao valor cheio, como no cupom de fidelidade
  for v_velho in select u.pedido_id from cupom_codigo_usos u where u.codigo_id = c.id and u.pedido_id <> p_pedido_id and _cupom_livre(u.pedido_id) loop
    perform cupom_soltar(v_velho);
  end loop;
  -- o pedido antigo pode ter sido pago no meio do caminho: aí ele não solta e o limite vale
  if _cupom_codigo_recusa(c, p.cliente_id) is not null then return 0; end if;
  insert into cupom_codigo_usos (pedido_id, codigo_id, cliente_id) values (p_pedido_id, c.id, p.cliente_id)
    on conflict (pedido_id) do update set codigo_id = excluded.codigo_id, criado_em = now();
  update pedidos set valor_total = valor_total - v_desc, cupom_desconto = v_desc where id = p_pedido_id;
  return v_desc;
end $$;

-- Cashback: porcentagem dos produtos pagos volta como saldo quando o pedido é concluído.
-- O saldo não vence: é a soma dos créditos menos os usos que ainda seguram desconto num pedido.
create table cashback_regras (
  loja_id uuid primary key references lojas(id) on delete cascade,
  ativa boolean not null default false,
  percentual numeric(4,1) not null default 5 check (percentual between 0.5 and 30)
);
create table cashback_creditos (
  pedido_id uuid primary key references pedidos(id) on delete cascade,
  loja_id uuid not null references lojas(id) on delete cascade,
  cliente_id uuid not null,
  valor numeric(10,2) not null check (valor > 0),
  criado_em timestamptz not null default now()
);
create index cashback_creditos_cliente on cashback_creditos (loja_id, cliente_id);
create table cashback_usos (
  pedido_id uuid primary key references pedidos(id) on delete cascade,
  loja_id uuid not null references lojas(id) on delete cascade,
  cliente_id uuid not null,
  criado_em timestamptz not null default now()
);
create index cashback_usos_cliente on cashback_usos (loja_id, cliente_id);

alter table cashback_regras enable row level security;
alter table cashback_creditos enable row level security;
alter table cashback_usos enable row level security;
revoke all on cashback_regras, cashback_creditos, cashback_usos from anon, authenticated;
grant select, insert, update on cashback_regras to authenticated;
grant select on cashback_creditos to authenticated;
grant all on cashback_regras, cashback_creditos, cashback_usos to service_role;
create policy cashback_regras_admin on cashback_regras for all to authenticated
  using (is_admin_da_loja(loja_id)) with check (is_admin_da_loja(loja_id));
create policy cashback_creditos_admin on cashback_creditos for select to authenticated using (is_admin_da_loja(loja_id));

-- o desconto do pedido é o que foi gasto do saldo enquanto o pedido o segura
create function _cashback_saldo(p_loja_id uuid, p_cliente_id uuid) returns numeric language sql stable security definer set search_path = public as $$
  select greatest(0,
    coalesce((select sum(valor) from cashback_creditos where loja_id = p_loja_id and cliente_id = p_cliente_id), 0)
    - coalesce((select sum(p.cupom_desconto) from cashback_usos u join pedidos p on p.id = u.pedido_id
        where u.loja_id = p_loja_id and u.cliente_id = p_cliente_id and not _cupom_livre(u.pedido_id)), 0))
$$;
create function cashback_saldo(p_loja_id uuid) returns numeric language sql stable security definer set search_path = public as $$
  select _cashback_saldo(p_loja_id, auth.uid())
$$;

create function cashback_aplicar(p_pedido_id uuid) returns numeric language plpgsql security definer set search_path = public as $$
declare p record; v_base numeric(10,2); v_desc numeric(10,2); v_velho uuid;
begin
  select loja_id, cliente_id, valor_total, cupom_desconto, status into p from pedidos where id = p_pedido_id for update;
  if not found or p.cliente_id is null or p.status <> 'aguardando_pagamento' or p.cupom_desconto > 0 then return 0; end if;
  -- dois pedidos do mesmo cliente ao mesmo tempo não gastam o saldo duas vezes
  perform pg_advisory_xact_lock(hashtextextended('cashback' || p.loja_id::text || p.cliente_id::text, 0));
  for v_velho in select u.pedido_id from cashback_usos u
    where u.loja_id = p.loja_id and u.cliente_id = p.cliente_id and u.pedido_id <> p_pedido_id and _cupom_livre(u.pedido_id) loop
    perform cupom_soltar(v_velho);
  end loop;
  select coalesce(sum(preco_no_momento * quantidade), 0) into v_base from pedido_itens where pedido_id = p_pedido_id;
  v_desc := least(_cashback_saldo(p.loja_id, p.cliente_id), v_base, p.valor_total - 1);
  if v_desc <= 0 then return 0; end if;
  insert into cashback_usos (pedido_id, loja_id, cliente_id) values (p_pedido_id, p.loja_id, p.cliente_id) on conflict (pedido_id) do nothing;
  update pedidos set valor_total = valor_total - v_desc, cupom_desconto = v_desc where id = p_pedido_id;
  return v_desc;
end $$;

create function _cashback_ao_retirar() returns trigger language plpgsql security definer set search_path = public as $$
declare r cashback_regras%rowtype; v_itens numeric(10,2); v_pago numeric(10,2); v_valor numeric(10,2);
begin
  begin
    select * into r from cashback_regras where loja_id = new.loja_id and ativa;
    if not found then return new; end if;
    if exists (select 1 from auth.users where id = new.cliente_id and coalesce(is_anonymous, false)) then return new; end if;
    select coalesce(sum(preco_no_momento * quantidade), 0) into v_itens from pedido_itens where pedido_id = new.id;
    -- cupom de frete grátis já zerou a taxa: nesse caso o total é só produto
    v_pago := new.valor_total - case when exists (select 1 from cupom_codigo_usos u join cupom_codigos c on c.id = u.codigo_id
        where u.pedido_id = new.id and c.tipo = 'frete' and new.cupom_desconto > 0) then 0 else coalesce(new.taxa_entrega, 0) end;
    v_valor := floor(least(v_itens, v_pago) * r.percentual) / 100;
    if v_valor > 0 then
      insert into cashback_creditos (pedido_id, loja_id, cliente_id, valor) values (new.id, new.loja_id, new.cliente_id, v_valor)
        on conflict (pedido_id) do nothing;
    end if;
  exception when others then
    raise warning 'cashback: %', sqlerrm;
  end;
  return new;
end $$;
create trigger pedidos_cashback after update of status on pedidos for each row
  when (new.status = 'retirado' and old.status is distinct from 'retirado' and new.cliente_id is not null)
  execute function _cashback_ao_retirar();

revoke all on function _cashback_saldo(uuid, uuid), cashback_saldo(uuid), cashback_aplicar(uuid), _cashback_ao_retirar() from public, anon, authenticated;
grant execute on function cashback_saldo(uuid) to authenticated;
grant execute on function cashback_aplicar(uuid), _cashback_saldo(uuid, uuid) to service_role;

-- Recuperação de cliente sumido: notificação (e cupom pessoal, se a loja quiser) pra quem parou de pedir.
create table recuperacao_regras (
  loja_id uuid primary key references lojas(id) on delete cascade,
  ativa boolean not null default false,
  dias int not null default 30 check (dias between 15 and 150),
  cupom_valor numeric(10,2) not null default 0 check (cupom_valor between 0 and 200),
  minimo_produtos numeric(10,2) not null default 0 check (minimo_produtos >= 0),
  mensagem text not null default 'Oi, {nome}! Faz tempo que você não pede com a gente.' check (char_length(mensagem) between 5 and 180)
);
-- uma vez por sumiço: a chave inclui o último pedido do cliente
create table recuperacao_envios (
  loja_id uuid not null references lojas(id) on delete cascade,
  cliente_id uuid not null references perfis(id) on delete cascade,
  ultimo_pedido_em timestamptz not null,
  enviado_em timestamptz not null default now(),
  primary key (loja_id, cliente_id, ultimo_pedido_em)
);
alter table cupons add column origem text not null default 'fidelidade' check (origem in ('fidelidade', 'recuperacao'));

alter table recuperacao_regras enable row level security;
alter table recuperacao_envios enable row level security;
revoke all on recuperacao_regras, recuperacao_envios from anon, authenticated;
grant select, insert, update on recuperacao_regras to authenticated;
grant select on recuperacao_envios to authenticated;
grant all on recuperacao_regras, recuperacao_envios to service_role;
create policy recuperacao_regras_admin on recuperacao_regras for all to authenticated
  using (is_admin_da_loja(loja_id)) with check (is_admin_da_loja(loja_id));
create policy recuperacao_envios_admin on recuperacao_envios for select to authenticated using (is_admin_da_loja(loja_id));

-- De hora em hora chama a rota de recuperação (mesmo segredo do polling do iFood).
-- Aplicar SÓ depois de publicar a rota. Pausar: select cron.unschedule('recuperacao-clientes');
select cron.schedule('recuperacao-clientes', '17 * * * *', $$
  select net.http_post(
    url := 'https://teifood.com.br/api/recuperacao/rodar',
    headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret_ifood')),
    body := '{}'::jsonb,
    timeout_milliseconds := 55000
  )
$$);

-- Agendamento de pedido no site. O horário fica em pedidos.origem_dados->>'agendado_para' (o painel já
-- mostra pedidos agendados do iFood por esse campo).
alter table loja_config
  add column agendamento_ativo boolean not null default false,
  add column agendamento_antecedencia_min int not null default 60 check (agendamento_antecedencia_min between 15 and 1440),
  add column agendamento_dias int not null default 2 check (agendamento_dias between 1 and 7);

-- durante a criação de um agendado (marca só desta transação) a hora de funcionamento não vale;
-- a chave manual de fechar a loja continua valendo
create or replace function loja_aberta_agora(p_loja_id uuid) returns boolean
language plpgsql stable security definer set search_path to 'public' as $$
declare c loja_config%rowtype;
begin
  select * into c from loja_config where loja_id = p_loja_id;
  if not found then return true; end if;
  if not c.aberto then return false; end if;
  if current_setting('app.agendado', true) = 'sim' then return true; end if;
  if not c.abertura_automatica then return true; end if;
  return horario_aberto(c.horario_funcionamento, c.endereco_uf, now());
end $$;

create function criar_pedido_agendado(p_cliente_id uuid, p_loja_id uuid, p_itens jsonb, p_gateway text, p_metodo text,
  p_quando timestamptz, p_entrega jsonb default null, p_taxa numeric default 0, p_distancia numeric default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare c loja_config%rowtype; v_id uuid;
begin
  select * into c from loja_config where loja_id = p_loja_id;
  if not found or not c.agendamento_ativo or p_quando is null or c.horario_funcionamento is null
     or p_quando < now() + make_interval(mins => c.agendamento_antecedencia_min - 10)
     or p_quando > now() + make_interval(days => c.agendamento_dias, hours => 1)
     or not horario_aberto(c.horario_funcionamento, c.endereco_uf, p_quando) then
    raise exception 'Este horário não está mais disponível. Escolha outro.';
  end if;
  perform set_config('app.agendado', 'sim', true);
  if p_entrega is null then
    v_id := _criar_pedido_core(p_cliente_id, p_loja_id, p_itens, p_gateway, p_metodo);
  else
    v_id := criar_pedido_entrega(p_cliente_id, p_loja_id, p_itens, p_gateway, p_metodo, p_entrega, p_taxa, p_distancia);
  end if;
  perform set_config('app.agendado', '', true);
  update pedidos set origem_dados = coalesce(origem_dados, '{}'::jsonb) || jsonb_build_object('agendado_para', p_quando) where id = v_id;
  return v_id;
end $$;
revoke all on function criar_pedido_agendado(uuid, uuid, jsonb, text, text, timestamptz, jsonb, numeric, numeric) from public, anon, authenticated;
grant execute on function criar_pedido_agendado(uuid, uuid, jsonb, text, text, timestamptz, jsonb, numeric, numeric) to service_role;

-- a previsão de um pedido agendado é o horário marcado, seja quem for que o ponha em preparo
create function _previsao_do_agendado() returns trigger language plpgsql set search_path = public as $$
begin
  if new.pronto_estimado_em is not null and old.status in ('aguardando_pagamento', 'recebido') then
    new.pronto_estimado_em := (new.origem_dados->>'agendado_para')::timestamptz;
  end if;
  return new;
end $$;
revoke all on function _previsao_do_agendado() from public, anon, authenticated;
create trigger pedidos_previsao_agendado before update on pedidos for each row
  when (new.origem = 'proprio' and new.origem_dados ? 'agendado_para')
  execute function _previsao_do_agendado();

-- O brinde abate só o produto: adicionais pagos e a diferença pra um tamanho maior continuam cobrados.
do $$
declare v_def text; v_novo text;
begin
  v_def := pg_get_functiondef('cupom_codigo_aplicar(uuid,text)'::regprocedure);
  v_novo := replace(v_def, 'select min(preco_no_momento) into v_desc from pedido_itens',
    'select min(least(
        preco_no_momento - coalesce((select sum((o->>''preco'')::numeric * coalesce((o->>''quantidade'')::int, 1)) from jsonb_array_elements(coalesce(opcoes, ''[]''::jsonb)) o), 0),
        (select min(t.preco) from produto_tamanhos t where t.produto_id = c.produto_id))) into v_desc from pedido_itens');
  if v_novo = v_def then raise exception 'cupom_codigo_aplicar mudou: conferir o brinde'; end if;
  execute v_novo;
end $$;

-- Anúncios na Meta (ver migrations-aplicadas/2027-01-21_anuncios_meta.sql)
create table meta_ads_conexoes (
  loja_id uuid primary key references lojas(id) on delete cascade,
  access_token text not null,
  expira_em timestamptz,
  conta_id text,
  conta_nome text,
  pagina_id text,
  pagina_nome text,
  criado_em timestamptz not null default now()
);

create table meta_ads_campanhas (
  id uuid primary key default gen_random_uuid(),
  loja_id uuid not null references lojas(id) on delete cascade,
  nome text not null,
  campanha_id text not null,
  conjunto_id text not null,
  anuncio_id text not null,
  orcamento_dia numeric(10,2) not null check (orcamento_dia > 0),
  dias int not null check (dias > 0),
  ativa boolean not null default false,
  criado_em timestamptz not null default now()
);
create index on meta_ads_campanhas (loja_id, criado_em desc);

alter table meta_ads_conexoes enable row level security;
alter table meta_ads_campanhas enable row level security;
revoke all on meta_ads_conexoes, meta_ads_campanhas from anon, authenticated;

-- 2027-01-22: anúncios (coluna config e bucket anuncios-midia)
-- Escolhas da campanha (objetivo, público, mídia, onde, total) e um bucket para as fotos e vídeos de anúncio.
alter table meta_ads_campanhas add column config jsonb;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('anuncios-midia', 'anuncios-midia', true, 52428800, array['image/jpeg', 'image/png', 'video/mp4', 'video/quicktime'])
on conflict (id) do nothing;

create policy "anuncios-midia: admin da loja insere" on storage.objects
  for insert with check (bucket_id = 'anuncios-midia' and is_admin_da_loja((split_part(name, '/', 1))::uuid));
create policy "anuncios-midia: admin da loja remove" on storage.objects
  for delete using (bucket_id = 'anuncios-midia' and is_admin_da_loja((split_part(name, '/', 1))::uuid));

