-- Aplicada em produção em 17/12/2026. Fase 5 (Expedição na tela de Pedidos).
-- 1) horários confiáveis de pronto / saída / conclusão, por trigger (pedido antigo fica nulo);
-- 2) responsável pela entrega própria (nome, em pedidos.entrega_dados);
-- 3) saída confirmada pelo iFood (evento DSP), só service_role;
-- 4) dois operadores: status e entrega passam a travar a linha, e pedido encerrado não muda mais.

begin;
set local lock_timeout = '5s';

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

commit;
