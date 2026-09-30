-- Entrega (delivery): base de dados. Plano em docs/plano-entrega.md. Aditiva: nada muda pra quem só retira.
-- Quem liga a entrega é cada loja (loja_config.entrega_ativa, padrão false).

-- Configuração por loja (loja_config tem leitura pública e update só do admin da loja).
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
