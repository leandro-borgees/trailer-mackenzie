-- Clientes vindos de integrações (iFood hoje; 99Food etc. depois), pra aparecerem em Gestão > Clientes.
-- Pedido de fora tem cliente_id nulo (o cliente não tem conta aqui), então o "cliente" é reconhecido por:
--   1) origem_dados->>'cliente_externo_id': id do cliente na plataforma (o mapeador de cada
--      integração grava; no iFood é customer.id); ou, se faltar,
--   2) o nome (minúsculo). O telefone NÃO serve: o iFood manda um 0800 virtual com código do pedido.
-- Só lê pedidos pagos (não conta aguardando_pagamento nem cancelado). Nova integração = só gravar
-- origem + cliente_externo_id no pedido; esta função não muda.

-- Preenche o id do cliente nos pedidos do iFood que já existem (vem do JSON cru do evento PLC).
update pedidos p
set origem_dados = coalesce(p.origem_dados, '{}'::jsonb) || jsonb_build_object('cliente_externo_id', e.cid)
from (
  select distinct on (loja_id, pedido_origem_id) loja_id, pedido_origem_id, pedido_json->'customer'->>'id' as cid
  from ifood_eventos
  where pedido_json->'customer'->>'id' is not null
  order by loja_id, pedido_origem_id, recebido_em
) e
where p.origem = 'ifood'
  and p.loja_id = e.loja_id
  and p.origem_pedido_id = e.pedido_origem_id
  and coalesce(p.origem_dados->>'cliente_externo_id', '') = '';

create or replace function clientes_externos(p_loja_id uuid)
returns table (
  origem text,
  chave text,
  nome text,
  celular text,
  pedidos bigint,
  total_gasto numeric,
  primeiro_pedido_em timestamptz,
  ultimo_pedido_em timestamptz
)
language sql
stable
security invoker
set search_path to 'public'
as $$
  select
    t.origem,
    t.chave,
    (array_agg(t.nome order by t.criado_em desc))[1],
    (array_agg(t.celular order by t.criado_em desc))[1],
    count(*),
    sum(t.valor_total),
    min(t.criado_em),
    max(t.criado_em)
  from (
    select
      p.origem,
      coalesce(nullif(p.origem_dados->>'cliente_externo_id', ''), 'nome:' || lower(trim(coalesce(p.cliente_nome_externo, '')))) as chave,
      p.cliente_nome_externo as nome,
      p.cliente_celular_externo as celular,
      p.valor_total,
      p.criado_em
    from pedidos p
    where p.loja_id = p_loja_id
      and p.origem <> 'proprio'
      and p.status not in ('aguardando_pagamento', 'cancelado')
      and is_admin_da_loja(p_loja_id)
  ) t
  group by t.origem, t.chave;
$$;

revoke all on function clientes_externos(uuid) from public;
grant execute on function clientes_externos(uuid) to authenticated, service_role;
