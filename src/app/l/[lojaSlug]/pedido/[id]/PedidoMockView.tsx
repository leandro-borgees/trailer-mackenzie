"use client";

import { notFound } from "next/navigation";
import { usePedidos } from "@/lib/pedidos/pedidos-store";
import { PedidoTrackingView } from "./PedidoTrackingView";

export function PedidoMockView({ id, nomeLoja }: { id: string; nomeLoja: string }) {
  const { getPedido } = usePedidos();
  const pedido = getPedido(id);

  if (!pedido) notFound();

  return <PedidoTrackingView pedido={pedido} nomeLoja={nomeLoja} />;
}
