-- Shipping do iFood (pedido fora da plataforma): andamento da entrega de pedido do SITE com entregador do iFood.
-- Guarda tudo em pedidos.entrega_dados -> 'ifood' (jsonb, já existe e o cliente lê: NUNCA colocar telefone ali).
-- Três funções só do servidor (service_role); nada muda em tabela, view ou política.
begin;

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

-- tipo novo de falha para o alerta do Shipping (tela /super-admin/saude)
alter table public.eventos_saude drop constraint if exists eventos_saude_tipo_check;
alter table public.eventos_saude add constraint eventos_saude_tipo_check
  check (tipo in ('cobranca', 'webhook_pagamento', 'ifood_polling', '99food_webhook', 'ifood_shipping'));

commit;
