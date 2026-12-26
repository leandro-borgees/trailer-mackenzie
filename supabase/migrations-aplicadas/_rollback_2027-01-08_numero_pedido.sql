drop view vw_pedidos_admin;
create view vw_pedidos_admin with (security_invoker = true) as
 SELECT id, cliente_id, status, valor_total, pagamento_gateway, pagamento_metodo, pagamento_referencia, criado_em, atualizado_em,
    loja_id, pronto_estimado_em, origem, origem_pedido_id, origem_codigo, cliente_nome_externo, cliente_celular_externo, origem_dados,
    tipo_entrega, endereco_entrega, distancia_km, taxa_entrega, entrega_status, entrega_dados, pronto_em, saiu_em, concluido_em,
    integracao_id, origem_nome, canal, cupom_desconto
   FROM pedidos
  WHERE status <> 'aguardando_pagamento'::text;
revoke insert, update, delete, truncate, references, trigger on vw_pedidos_admin from public, anon, authenticated;
revoke select on vw_pedidos_admin from public, anon;
grant select on vw_pedidos_admin to authenticated;
alter table pedidos drop column numero;
