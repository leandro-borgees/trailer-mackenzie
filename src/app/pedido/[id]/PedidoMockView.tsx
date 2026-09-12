"use client";

import { notFound } from "next/navigation";
import { usePedidos } from "@/lib/pedidos/pedidos-store";
import { PedidoTrackingView } from "./PedidoTrackingView";

export function PedidoMockView({ id }: { id: string }) {
  const { getPedido } = usePedidos();
  const pedido = getPedido(id);

  if (!pedido) notFound();

  return <PedidoTrackingView pedido={pedido} />;
}
