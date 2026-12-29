-- Mostra QUAL item o cliente quer cancelar quando a negociação do iFood é PARTIAL_CANCELLATION
-- (hoje a tela só dizia "cliente pediu para cancelar", sem dizer qual item/complemento).
-- ⚠️ NÃO aplicada ainda: rode este arquivo no SQL Editor do Supabase (projeto "Trailer Vila Mackenzie").

alter table ifood_disputas add column if not exists itens jsonb;

create or replace function public.ifood_registrar_disputa(
  p_loja_id uuid, p_disputa_id text, p_pedido_origem_id text, p_acao text, p_tipo text,
  p_mensagem text, p_expira_em timestamptz, p_acao_timeout text, p_alternativas jsonb,
  p_integracao_id uuid default null, p_itens jsonb default null
) returns text
language plpgsql security definer set search_path to 'public' as $$
declare
  v_pedido_id uuid;
  v_integracao uuid := p_integracao_id;
begin
  select id, coalesce(v_integracao, integracao_id) into v_pedido_id, v_integracao from pedidos
    where loja_id = p_loja_id and origem = 'ifood' and origem_pedido_id = p_pedido_origem_id
      and (p_integracao_id is null or integracao_id is null or integracao_id = p_integracao_id);

  insert into ifood_disputas (id, loja_id, pedido_id, pedido_origem_id, acao, tipo, mensagem, expira_em, acao_timeout, alternativas, itens, integracao_id)
  values (p_disputa_id, p_loja_id, v_pedido_id, p_pedido_origem_id, p_acao, p_tipo, p_mensagem, p_expira_em, p_acao_timeout, p_alternativas, p_itens, v_integracao)
  on conflict (id) do nothing;

  return p_disputa_id;
end;
$$;
