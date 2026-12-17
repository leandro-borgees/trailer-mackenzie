-- Definição de produção de confirmar_pagamento_pedido em 2026-12-17 (pg_get_functiondef), antes de 2026-12-17_estoque.sql.
CREATE OR REPLACE FUNCTION public.confirmar_pagamento_pedido(p_id uuid, p_referencia text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  update pedidos p
  set status = 'em_preparo',
      pagamento_referencia = p_referencia,
      pronto_estimado_em = now() + make_interval(
        mins => coalesce((select tempo_preparo_minutos from loja_config where loja_id = p.loja_id), 20)
              + case when p.tipo_entrega = 'entrega'
                     then coalesce((select entrega_acrescimo_min from loja_config where loja_id = p.loja_id), 0) else 0 end
      ),
      atualizado_em = now()
  where p.id = p_id and p.status = 'aguardando_pagamento';
end;
$function$
;
