"use client";

import { useCallback, useEffect } from "react";
import { useCarrinho } from "@/lib/cart/cart-context";
import { acaoDoPixPendente, esquecerPixPendente, esquecerTodosPixPendentes, lerPixPendentes } from "@/lib/cart/pix-pendente";
import { useLoja } from "@/lib/loja/loja-context";
import { createClient } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/supabase/is-configured";

type Pedido = Parameters<typeof acaoDoPixPendente>[1];

/** Tira do carrinho o que um Pix pendente já pagou. Consulta o banco uma vez ao
 * abrir a tela; `pedido` é o pedido que a tela já tem (acompanhamento). */
export function useCarrinhoPago(pedido?: Pedido) {
  const { loja } = useLoja();
  const { itens, descontar, carregado } = useCarrinho();
  const vazio = itens.length === 0;
  const id = pedido?.id;
  const status = pedido?.status;
  const estoque = pedido?.estoque_pendente_em;

  const aplicar = useCallback(
    (p: Pedido) => {
      const pendentes = lerPixPendentes(loja.id);
      const acao = acaoDoPixPendente(pendentes, p);
      if (acao === "manter") return;
      esquecerPixPendente(loja.id, p.id);
      if (acao === "descontar") descontar(pendentes.find((x) => x.id === p.id)!.itens);
    },
    [loja.id, descontar],
  );

  useEffect(() => {
    if (carregado && vazio) esquecerTodosPixPendentes(loja.id);
  }, [carregado, vazio, loja.id]);

  // só depois de o carrinho salvo ter sido lido, senão a leitura desfaz o desconto
  useEffect(() => {
    if (carregado && id && status) aplicar({ id, status, estoque_pendente_em: estoque });
  }, [carregado, id, status, estoque, aplicar]);

  useEffect(() => {
    if (!carregado || !isSupabaseConfigured) return;
    const ids = lerPixPendentes(loja.id).map((p) => p.id);
    if (ids.length === 0) return;
    const supabase = createClient();
    supabase.auth
      .getSession()
      .then(() => supabase.from("pedidos").select("id, status, estoque_pendente_em").in("id", ids))
      .then(({ data }) => (data as Pedido[] | null)?.forEach(aplicar))
      // sem rede: os ids continuam guardados e a próxima tela tenta de novo
      .catch((e) => console.error(e));
  }, [carregado, loja.id, aplicar]);

  return aplicar;
}
