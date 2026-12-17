-- Desfaz 2026-12-19_expedicao.sql. Publique antes o código anterior: apaga os horários gravados.
begin;
set local lock_timeout = '5s';
drop function ifood_registrar_saida(uuid, text, timestamptz);
drop function pedido_definir_responsavel(uuid, text, text);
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
    from pedidos where id = p_id;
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

drop trigger pedidos_marcar_horarios on pedidos;
drop function _pedidos_marcar_horarios();
drop view vw_pedidos_admin;
alter table pedidos drop column pronto_em, drop column saiu_em, drop column concluido_em;
create view vw_pedidos_admin with (security_invoker = true) as
  select id, cliente_id, status, valor_total, pagamento_gateway, pagamento_metodo, pagamento_referencia,
         criado_em, atualizado_em, loja_id, pronto_estimado_em, origem, origem_pedido_id, origem_codigo,
         cliente_nome_externo, cliente_celular_externo, origem_dados, tipo_entrega, endereco_entrega,
         distancia_km, taxa_entrega, entrega_status, entrega_dados
    from pedidos
   where status <> 'aguardando_pagamento';
grant select on vw_pedidos_admin to anon, authenticated, service_role;
commit;
