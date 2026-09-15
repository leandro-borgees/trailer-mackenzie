"use client";

import type { ReactNode } from "react";
import { CarrinhoProvider } from "@/lib/cart/cart-context";
import { PedidosProvider } from "@/lib/pedidos/pedidos-store";
import { ProdutosProvider } from "@/lib/produtos/produtos-store";
import { ToastProvider } from "@/components/ui/toast/toast-context";

export function Providers({ children }: { children: ReactNode }) {
  return (
    <ToastProvider>
      <CarrinhoProvider>
        <PedidosProvider>
          <ProdutosProvider>{children}</ProdutosProvider>
        </PedidosProvider>
      </CarrinhoProvider>
    </ToastProvider>
  );
}
