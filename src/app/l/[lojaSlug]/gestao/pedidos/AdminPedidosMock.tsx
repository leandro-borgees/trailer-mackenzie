"use client";

import { usePedidos } from "@/lib/pedidos/pedidos-store";
import { AdminPedidosView } from "./AdminPedidosView";

export function AdminPedidosMock({ nomeLoja }: { nomeLoja: string }) {
  const { pedidosAdmin, avancarStatus } = usePedidos();
  return <AdminPedidosView nomeLoja={nomeLoja} pedidos={pedidosAdmin()} onAvancar={avancarStatus} />;
}
