-- Observação do pedido inteiro, escrita pelo cliente no checkout (a do item continua em pedido_itens.observacoes).
-- Quem grava é o servidor (service role), em /api/pagamento/criar.
alter table public.pedidos add column if not exists observacao text check (char_length(observacao) <= 300);

create or replace view public.vw_pedidos_admin with (security_invoker = true) as
 select id, cliente_id, status, valor_total, pagamento_gateway, pagamento_metodo, pagamento_referencia, criado_em,
    atualizado_em, loja_id, pronto_estimado_em, origem, origem_pedido_id, origem_codigo, cliente_nome_externo,
    cliente_celular_externo, origem_dados, tipo_entrega, endereco_entrega, distancia_km, taxa_entrega, entrega_status,
    entrega_dados, pronto_em, saiu_em, concluido_em, integracao_id, origem_nome, canal, cupom_desconto, numero,
    recebimento_pendente, troco_para, observacao
   from public.pedidos
  where status <> 'aguardando_pagamento';
