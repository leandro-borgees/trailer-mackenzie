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
