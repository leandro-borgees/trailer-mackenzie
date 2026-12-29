-- IMPORTAÇÃO DE CLIENTES E HISTÓRICO DE PEDIDOS (2027-01-30)
-- Continuação do item 4 do relatório BigDim->TeiFood (29/12/2026): a importação de clientes
-- (clientes_manuais) já existia; isto acrescenta a importação do HISTÓRICO DE PEDIDOS do
-- sistema anterior do lojista (ex.: BigDim), puramente informativo.
--
-- Decisão de desenho: pedido importado NUNCA vira linha em `pedidos`. Ele não passou por
-- pagamento, estoque, nota fiscal nem pelos triggers que mantêm `clientes_loja`/`transacoes` —
-- forçar isso distorceria Receita, Relatórios, Caixa e Fiscal com dado que nunca aconteceu no
-- Trailler. Em vez disso, histórico importado vive em tabelas próprias, só de leitura/consulta,
-- com um vínculo opcional a um cliente de `clientes_manuais` (criado na mesma importação, se
-- precisar) pra aparecer junto com o cadastro do cliente.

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

-- pedido_itens_importados não tem loja_id direto: confere pela loja do pedido importado dono da linha.
create policy "pedido_itens_importados: admin da loja gerencia" on pedido_itens_importados
  for all using (
    exists (select 1 from pedidos_importados p where p.id = pedido_importado_id and is_admin_da_loja(p.loja_id))
  ) with check (
    exists (select 1 from pedidos_importados p where p.id = pedido_importado_id and is_admin_da_loja(p.loja_id))
  );
