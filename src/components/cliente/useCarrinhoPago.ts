"use client";

import { useCallback, useEffect } from "react";
import { useCarrinho } from "@/lib/cart/cart-context";
import { acaoDoPixPendente, esquecerPixPendente, lerPixPendente } from "@/lib/cart/pix-pendente";
import { useLoja } from "@/lib/loja/loja-context";
import { createClient } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/supabase/is-configured";

type Pedido = Parameters<typeof acaoDoPixPendente>[1];

/** Limpa o carrinho quando o Pix pendente aparece pago. Consulta o banco uma vez
 * ao abrir a tela; `pedido` é o pedido que a tela já tem (acompanhamento). */
export function useCarrinhoPago(pedido?: Pedido) {
  const { loja } = useLoja();
  const { limpar, carregado } = useCarrinho();
  const id = pedido?.id;
  const status = pedido?.status;
  const estoque = pedido?.estoque_pendente_em;

  const aplicar = useCallback(
    (p: Pedido) => {
      const acao = acaoDoPixPendente(lerPixPendente(loja.id), p);
      if (acao === "manter") return;
      esquecerPixPendente(loja.id);
      if (acao === "limpar") limpar();
    },
    [loja.id, limpar],
  );

  // só depois de o carrinho salvo ter sido lido, senão a leitura desfaz a limpeza
  useEffect(() => {
    if (carregado && id && status) aplicar({ id, status, estoque_pendente_em: estoque });
  }, [carregado, id, status, estoque, aplicar]);

  useEffect(() => {
    const pendente = carregado ? lerPixPendente(loja.id) : null;
    if (!pendente || !isSupabaseConfigured) return;
    const supabase = createClient();
    supabase.auth
      .getSession()
      .then(() => supabase.from("pedidos").select("id, status, estoque_pendente_em").eq("id", pendente).maybeSingle())
      .then(({ data }) => {
        if (data) aplicar(data as Pedido);
      });
  }, [carregado, loja.id, aplicar]);
}
