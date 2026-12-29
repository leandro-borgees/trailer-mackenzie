-- Aplicada em 29/12/2026 (produção, projeto "Trailer Vila Mackenzie").
-- Relatório TeiFood x BigDim (29/12/2026), item 6: desconto por forma de pagamento na
-- entrega/retirada (ex.: Pix na entrega 2%, dinheiro 1%), aplicado no total do pedido.
alter table loja_config add column na_entrega_descontos jsonb;
alter table pedidos add column desconto_forma_pagamento numeric(10,2);

create or replace function public.pedido_confirmar_na_entrega(p_id uuid, p_forma text, p_troco numeric DEFAULT NULL::numeric)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare p record; c record; v_cel text; v_status text; v_pct numeric; v_novo_total numeric; v_desconto numeric;
begin
  -- o pedido nasce pelo criar_pedido de sempre (que só conhece gateway online) e vira "na entrega" aqui
  select id, loja_id, cliente_id, valor_total, tipo_entrega into p
    from pedidos where id = p_id and status = 'aguardando_pagamento' and origem = 'proprio'
      and pagamento_referencia is null and estoque_pendente_em is null
    for update;
  if not found then raise exception 'pedido_invalido'; end if;
  select * into c from loja_config where loja_id = p.loja_id;
  if p_forma is null or not (p_forma = any (c.na_entrega_formas)) then raise exception 'forma_indisponivel'; end if;
  if c.na_entrega_valor_max is not null and p.valor_total > c.na_entrega_valor_max then raise exception 'valor_acima'; end if;

  -- desconto por forma (ex.: Pix na entrega 2%, dinheiro 1%) sai do total ANTES de conferir
  -- o troco, pra o troco cobrir o valor já com desconto, não o cheio
  v_pct := coalesce((c.na_entrega_descontos->>p_forma)::numeric, 0);
  if v_pct < 0 or v_pct > 100 then v_pct := 0; end if;
  v_novo_total := round(p.valor_total * (1 - v_pct / 100), 2);
  v_desconto := p.valor_total - v_novo_total;

  if p_forma <> 'dinheiro' then p_troco := null;
  elsif p_troco is not null and p_troco < v_novo_total then raise exception 'troco_menor'; end if;

  -- um pedido a receber em aberto por celular (há pedido sem conta: o cliente_id não serve)
  select regexp_replace(celular, '\D', '', 'g') into v_cel from perfis where id = p.cliente_id;
  if coalesce(v_cel, '') = '' then raise exception 'sem_celular'; end if;
  perform pg_advisory_xact_lock(hashtextextended(p.loja_id::text || v_cel, 0));
  if exists (
    select 1 from pedidos o join perfis f on f.id = o.cliente_id
    where o.loja_id = p.loja_id and o.recebimento_pendente and o.status not in ('retirado','cancelado')
      and regexp_replace(f.celular, '\D', '', 'g') = v_cel
  ) then raise exception 'pedido_em_aberto'; end if;

  v_status := case when c.na_entrega_aceite then 'recebido' else 'em_preparo' end;
  update pedidos set status = v_status, recebimento_pendente = true, troco_para = p_troco,
    pagamento_gateway = 'na_entrega', pagamento_metodo = p_forma,
    valor_total = v_novo_total, desconto_forma_pagamento = case when v_desconto > 0 then v_desconto end,
    pronto_estimado_em = case when c.na_entrega_aceite then null else now() + make_interval(
      mins => coalesce(c.tempo_preparo_minutos, 20) + case when p.tipo_entrega = 'entrega' then coalesce(c.entrega_acrescimo_min, 0) else 0 end) end,
    atualizado_em = now()
  where id = p_id;
  return v_status;
end $function$;
