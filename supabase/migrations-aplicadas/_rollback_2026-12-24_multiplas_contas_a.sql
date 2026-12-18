-- Desfaz 2026-12-24_multiplas_contas_a.sql. SÓ vale enquanto a etapa B NÃO foi aplicada e o código novo não está no ar.
-- Perde: vínculos por conexão, nomes curtos e a ligação pedido→conexão (os pedidos em si ficam).

-- RPCs: volta as assinaturas antigas (definições de 2026-09-30/2026-12-17/2026-12-19, ver backups ao lado).
drop function if exists public.ifood_registrar_pedido(uuid, text, text, numeric, text, text, jsonb, jsonb, timestamptz, text, uuid);
drop function if exists public.food99_registrar_pedido(uuid, jsonb, text, uuid);
drop function if exists public.ifood_atualizar_status(uuid, text, text, uuid);
drop function if exists public.ifood_registrar_saida(uuid, text, timestamptz, uuid);
drop function if exists public.food99_atualizar_status(uuid, text, text, jsonb, uuid);
drop function if exists public.ifood_registrar_disputa(uuid, text, text, text, text, text, timestamptz, text, jsonb, uuid);

-- ATENÇÃO: recriar as versões antigas das 6 funções acima a partir dos arquivos:
--   2026-12-17_estoque.sql (ifood_registrar_pedido), 2026-09-30_pedidos_origem_ifood.sql (ifood_atualizar_status),
--   2026-12-19_expedicao.sql (ifood_registrar_saida), 2026-09-30_ifood_disputas.sql (ifood_registrar_disputa),
--   2026-12-17_99food.sql (food99_registrar_pedido, food99_atualizar_status) e depois reaplicar os grants só pra service_role.
-- E as de estoque: _estoque_baixar_externo e _insumos_baixar_externo (versões em 2026-12-22_ingredientes_checkout.sql).

drop function if exists public._item_externo_produto(uuid, uuid, text);
drop table if exists public.produto_vinculos_externos;

create or replace view public.vw_pedidos_admin as
 select id, cliente_id, status, valor_total, pagamento_gateway, pagamento_metodo, pagamento_referencia,
        criado_em, atualizado_em, loja_id, pronto_estimado_em, origem, origem_pedido_id, origem_codigo,
        cliente_nome_externo, cliente_celular_externo, origem_dados, tipo_entrega, endereco_entrega,
        distancia_km, taxa_entrega, entrega_status, entrega_dados, pronto_em, saiu_em, concluido_em
   from public.pedidos
  where status <> 'aguardando_pagamento'::text;

alter table public.ifood_disputas drop column if exists integracao_id;
alter table public.food99_eventos drop column if exists integracao_id;
alter table public.ifood_eventos drop column if exists integracao_id;
drop index if exists public.idx_pedidos_integracao;
alter table public.pedidos drop column if exists origem_nome, drop column if exists integracao_id;

drop index if exists public.uq_loja_integracoes_app_shop;
drop index if exists public.idx_loja_integracoes_autorizacao;
alter table public.loja_integracoes drop column if exists nome_curto, drop column if exists app_shop_id, drop column if exists autorizacao_id;

drop table if exists public.integracao_sessoes;
drop table if exists public.integracao_autorizacoes;
