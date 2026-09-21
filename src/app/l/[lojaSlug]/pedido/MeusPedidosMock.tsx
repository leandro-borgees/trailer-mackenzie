"use client";

import { usePedidos } from "@/lib/pedidos/pedidos-store";
import { MeusPedidosView } from "./MeusPedidosView";

export function MeusPedidosMock({ clienteId, nomeLoja }: { clienteId: string; nomeLoja: string }) {
  const { pedidosDoCliente } = usePedidos();
  return <MeusPedidosView pedidos={pedidosDoCliente(clienteId)} nomeLoja={nomeLoja} />;
}
