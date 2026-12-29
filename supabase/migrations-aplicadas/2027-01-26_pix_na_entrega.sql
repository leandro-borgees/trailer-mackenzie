-- Aplicada em 29/12/2026 (produção, projeto "Trailer Vila Mackenzie").
-- Relatório de limitações da migração BigDim->TeiFood (29/12/2026), item 6:
-- só dinheiro/maquininha/vale podiam ser marcados pra "pagar na entrega"; faltava Pix (BigDim
-- oferece com 2% de desconto, mas aqui o Pix fora do gateway não tem como a loja confirmar
-- sozinha sem risco de fraude, então entra como MAIS UMA forma marcável, sem desconto automático
-- — igual às outras formas na_entrega, sem integração com o Mercado Pago).
alter table loja_config drop constraint loja_config_na_entrega_formas_check;
alter table loja_config add constraint loja_config_na_entrega_formas_check
  check (na_entrega_formas <@ array['dinheiro','pix_entrega','debito_entrega','credito_entrega','vr_alelo','va_alelo','vr_pluxee','va_pluxee','ticket']);

alter table pedidos drop constraint pedidos_pagamento_metodo_check;
alter table pedidos add constraint pedidos_pagamento_metodo_check
  check (pagamento_metodo in ('pix','debito','credito','fiado','misto','dinheiro','pix_entrega','debito_entrega','credito_entrega','vr_alelo','va_alelo','vr_pluxee','va_pluxee','ticket'));

create or replace function pedido_registrar_recebimento(p_id uuid, p_forma text) returns boolean
language plpgsql security definer set search_path = public as $$
declare p record; s uuid; v_forma text;
begin
  select loja_id, status, valor_total, recebimento_pendente into p from pedidos where id = p_id for update;
  if not found or not coalesce(is_admin_da_loja(p.loja_id), false) then raise exception 'Acesso negado.'; end if;
  if not p.recebimento_pendente then return true; end if;
  if p.status = 'cancelado' then raise exception 'Este pedido foi cancelado.'; end if;
  if p.status = 'recebido' then raise exception 'Aceite o pedido antes de registrar o recebimento.'; end if;
  if p_forma is null or not (p_forma = any (array['dinheiro','pix_entrega','debito_entrega','credito_entrega','vr_alelo','va_alelo','vr_pluxee','va_pluxee','ticket'])) then raise exception 'Forma de pagamento inválida.'; end if;
  update pedidos set recebimento_pendente = false, pago_em = now(), pagamento_metodo = p_forma, atualizado_em = now() where id = p_id;

  -- o caixa só conhece dinheiro e maquininha; Pix na entrega e vale ficam só nos relatórios
  v_forma := case p_forma when 'dinheiro' then 'dinheiro' when 'debito_entrega' then 'debito' when 'credito_entrega' then 'credito' end;
  if v_forma is null then return true; end if;
  select id into s from caixa_sessoes where loja_id = p.loja_id and fechado_em is null for update;
  if s is not null then
    insert into caixa_movimentos (loja_id, sessao_id, tipo, forma, valor, pedido_id, criado_por)
    values (p.loja_id, s, 'venda', v_forma, p.valor_total, p_id, auth.uid());
  end if;
  return s is not null;
end $$;
