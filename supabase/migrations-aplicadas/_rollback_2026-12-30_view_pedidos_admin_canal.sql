-- Desfaz 2026-12-30_view_pedidos_admin_canal. Tirar coluna de view exige drop; os grants são refeitos
-- como em 2026-12-28_view_pedidos_admin_invoker.

begin;
drop view public.vw_pedidos_admin;

create view public.vw_pedidos_admin with (security_invoker = true) as
 select id, cliente_id, status, valor_total, pagamento_gateway, pagamento_metodo, pagamento_referencia,
        criado_em, atualizado_em, loja_id, pronto_estimado_em, origem, origem_pedido_id, origem_codigo,
        cliente_nome_externo, cliente_celular_externo, origem_dados, tipo_entrega, endereco_entrega,
        distancia_km, taxa_entrega, entrega_status, entrega_dados, pronto_em, saiu_em, concluido_em,
        integracao_id, origem_nome
   from public.pedidos
  where status <> 'aguardando_pagamento'::text;

revoke insert, update, delete, truncate, references, trigger on public.vw_pedidos_admin from public, anon, authenticated;
revoke select on public.vw_pedidos_admin from public, anon;
grant select on public.vw_pedidos_admin to authenticated;
grant all on public.vw_pedidos_admin to service_role;
commit;
