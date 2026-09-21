"use client";

import type { ReactNode } from "react";
import { PedidosProvider } from "@/lib/pedidos/pedidos-store";
import { ProdutosProvider } from "@/lib/produtos/produtos-store";
import { ToastProvider } from "@/components/ui/toast/toast-context";

// CarrinhoProvider fica dentro do layout de /l/[lojaSlug] — o carrinho só
// faz sentido dentro do contexto de uma loja específica.
export function Providers({ children }: { children: ReactNode }) {
  return (
    <ToastProvider>
      <PedidosProvider>
        <ProdutosProvider>{children}</ProdutosProvider>
      </PedidosProvider>
    </ToastProvider>
  );
}
