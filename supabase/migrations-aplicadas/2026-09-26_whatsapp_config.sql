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
