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
