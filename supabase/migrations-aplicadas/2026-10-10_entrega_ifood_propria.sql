-- Entrega própria de pedido do iFood (2026-10-10): o painel ganha a etapa "Saiu para entrega" (dispatch)
-- também para pedido com origem 'ifood'. Antes a função só aceitava tipo_entrega = 'entrega' (entrega do
-- sistema) e exigia entrega_status = 'aguardando_despacho' (nulo em pedido do iFood).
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

-- A regra "retirada => entrega_status nulo" bloqueava gravar a_caminho/entregue em pedido do iFood
-- (tipo_entrega = 'retirada' por padrão). Pedido com origem 'ifood' pode ter entrega_status.
alter table public.pedidos drop constraint pedidos_entrega_conforme;
alter table public.pedidos add constraint pedidos_entrega_conforme check (
  (
    tipo_entrega = 'retirada' and endereco_entrega is null and taxa_entrega = 0
    and (entrega_status is null or origem = 'ifood')
  )
  or (tipo_entrega = 'entrega' and endereco_entrega is not null and entrega_status is not null)
);
