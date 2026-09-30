-- Entrega, fase 3 (banco): o painel do lojista enxerga os dados da entrega e avança o andamento.
-- Plano em docs/plano-entrega.md.

-- vw_pedidos_admin lista as colunas à mão (não é "select *"): sem recriar, a view não mostra os campos novos.
-- create or replace só pode ACRESCENTAR colunas no fim; as antigas ficam iguais.
create or replace view vw_pedidos_admin with (security_invoker = true) as
  select id,
         cliente_id,
         status,
         valor_total,
         pagamento_gateway,
         pagamento_metodo,
         pagamento_referencia,
         criado_em,
         atualizado_em,
         loja_id,
         pronto_estimado_em,
         origem,
         origem_pedido_id,
         origem_codigo,
         cliente_nome_externo,
         cliente_celular_externo,
         origem_dados,
         tipo_entrega,
         endereco_entrega,
         distancia_km,
         taxa_entrega,
         entrega_status,
         entrega_dados
    from pedidos
   where status <> 'aguardando_pagamento';

-- Andamento da entrega própria (o admin da loja). Regras:
--   a_caminho: o pedido já saiu da cozinha -> status vira 'finalizado' (pronto) e entrega_status 'a_caminho'.
--   entregue: só depois de 'a_caminho' -> status 'retirado' (fim do pedido, como a retirada) e 'entregue'.
-- Só pedido de entrega, e só por admin da loja; pedido cancelado/finalizado não muda.
create or replace function atualizar_entrega_pedido(p_id uuid, p_entrega_status text)
returns void
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_loja uuid;
  v_tipo text;
  v_status text;
  v_entrega text;
begin
  select loja_id, tipo_entrega, status, entrega_status into v_loja, v_tipo, v_status, v_entrega from pedidos where id = p_id;
  if v_loja is null then
    raise exception 'Pedido não encontrado';
  end if;
  if not is_admin_da_loja(v_loja) then
    raise exception 'Apenas o admin da loja pode alterar a entrega do pedido';
  end if;
  if v_tipo <> 'entrega' then
    raise exception 'Este pedido não é de entrega.';
  end if;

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
$$;

-- Toda função nova nasce liberada pra anon/authenticated no Supabase. Esta é de admin logado:
-- authenticated pode (ela mesma checa is_admin_da_loja); anon não.
revoke all on function atualizar_entrega_pedido(uuid, text) from anon;
