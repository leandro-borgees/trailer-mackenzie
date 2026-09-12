"use client";

import { usePedidos } from "@/lib/pedidos/pedidos-store";
import { AdminPedidosView } from "./AdminPedidosView";

export function AdminPedidosMock() {
  const { pedidosAdmin, avancarStatus } = usePedidos();
  return <AdminPedidosView pedidos={pedidosAdmin()} onAvancar={avancarStatus} />;
}
