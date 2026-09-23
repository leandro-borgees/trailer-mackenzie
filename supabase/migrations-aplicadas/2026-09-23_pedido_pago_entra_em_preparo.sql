-- APLICADA em 2026-09-23 (Supabase Trailer Vila Mackenzie), depois do deploy
-- do código que aceita "em_preparo" na tela de Pix e no alerta sonoro do admin.
--
-- 1) Pedido pago entra direto em "em_preparo", com a previsão de retirada.
-- 2) Lojas novas nascem com o bordô da MesaViva (lojas existentes não mudam).

create or replace function public.confirmar_pagamento_pedido(p_id uuid, p_referencia text)
returns void
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  update pedidos p
  set status = 'em_preparo',
      pagamento_referencia = p_referencia,
      pronto_estimado_em = now() + make_interval(
        mins => coalesce((select tempo_preparo_minutos from loja_config where loja_id = p.loja_id), 20)
      ),
      atualizado_em = now()
  where p.id = p_id and p.status = 'aguardando_pagamento';
end;
$$;

alter table public.lojas alter column cor_primaria set default '#7c1c1c';

-- Reverter: recriar a função com status = 'recebido' (sem pronto_estimado_em)
-- e: alter table public.lojas alter column cor_primaria set default '#ff7a00';
