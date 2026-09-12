"use client";

import { useState } from "react";
import { avancarStatusSupabase } from "@/lib/data/pedidos-actions";
import { AdminPedidosView } from "./AdminPedidosView";
import type { PedidoAdmin, StatusPedido } from "@/lib/types";

export function AdminPedidosSupabase({ pedidosIniciais }: { pedidosIniciais: PedidoAdmin[] }) {
  const [pedidos, setPedidos] = useState(pedidosIniciais);

  async function onAvancar(pedidoId: string, novoStatus: StatusPedido) {
    const anterior = pedidos;
    setPedidos((atual) =>
      atual.map((p) => (p.id === pedidoId ? { ...p, status: novoStatus } : p)),
    );
    try {
      await avancarStatusSupabase(pedidoId, novoStatus);
    } catch (e) {
      setPedidos(anterior);
      console.error(e);
      alert("Não deu pra atualizar o status desse pedido. Tente de novo.");
    }
  }

  return <AdminPedidosView pedidos={pedidos} onAvancar={onAvancar} />;
}
