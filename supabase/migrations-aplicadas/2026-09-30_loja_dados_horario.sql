-- Dados da loja (Gestão > Configurações): telefone, endereço de retirada,
-- horário de funcionamento semanal e abertura automática.
-- Aditiva: loja_config já tem leitura pública (o cliente vê endereço e horário)
-- e update só pra admin da loja (is_admin_da_loja), então não precisa de RPC.
-- horario_funcionamento: jsonb [{dia:0..6 (0=domingo), ativo, abre:"HH:MM", fecha:"HH:MM"}].
-- Se fecha <= abre, o expediente vai até o dia seguinte (ex.: 18:00 → 01:00).
-- abertura_automatica = false (padrão): só vale a chave manual "aberto".
-- true: a loja só está aberta dentro do horário E com a chave manual ligada.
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
