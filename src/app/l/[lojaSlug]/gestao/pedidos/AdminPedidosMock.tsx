"use client";

import { usePedidos } from "@/lib/pedidos/pedidos-store";
import { AdminPedidosView } from "./AdminPedidosView";

export function AdminPedidosMock({ nomeLoja, atalho }: { nomeLoja: string; atalho?: "atencao" | "coleta" | "expedicao" | null }) {
  const { pedidosAdmin, avancarStatus } = usePedidos();
  return <AdminPedidosView nomeLoja={nomeLoja} atalho={atalho} pedidos={pedidosAdmin()} onAvancar={avancarStatus} />;
}
