-- Uma loja do iFood só pode estar ligada a UMA loja do Trailler: com duas
-- conexões ao mesmo merchant, o polling entregaria os pedidos pra uma delas
-- de forma aleatória.
create unique index uq_loja_integracoes_merchant on loja_integracoes (provedor, merchant_id) where merchant_id is not null;
