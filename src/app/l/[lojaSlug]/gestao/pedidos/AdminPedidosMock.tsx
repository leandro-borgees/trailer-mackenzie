"use client";

import { useState } from "react";
import { usePedidos } from "@/lib/pedidos/pedidos-store";
import type { ContaParaNome } from "@/lib/integracoes/nomes";
import type { Disputa, PedidoAdmin } from "@/lib/types";
import { AdminPedidosView } from "./AdminPedidosView";

interface Demo {
  pedidos: PedidoAdmin[];
  disputas: Disputa[];
  contas: ContaParaNome[];
}

export function AdminPedidosMock({ nomeLoja, atalho, demo }: { nomeLoja: string; atalho?: "atencao" | "coleta" | "expedicao" | null; demo?: Demo }) {
  const { pedidosAdmin, avancarStatus } = usePedidos();
  // demonstração: as ações valem só nesta tela (recarregar volta ao começo)
  const [pedidos, setPedidos] = useState(demo?.pedidos ?? []);
  const [disputas, setDisputas] = useState(demo?.disputas ?? []);
  const mudar = (id: string, dados: Partial<PedidoAdmin>) => setPedidos((l) => l.map((p) => (p.id === id ? { ...p, ...dados } : p)));

  if (!demo) return <AdminPedidosView nomeLoja={nomeLoja} atalho={atalho} pedidos={pedidosAdmin()} onAvancar={avancarStatus} />;

  return (
    <AdminPedidosView
      nomeLoja={nomeLoja}
      atalho={atalho}
      pedidos={pedidos}
      contas={demo.contas}
      disputas={disputas}
      onAvancar={(id, status) => mudar(id, { status })}
      onEntrega={(id, novo) => mudar(id, novo === "entregue" ? { entrega_status: novo, status: "retirado" } : { entrega_status: novo })}
      onDefinirResponsavel={async (id, nome) => {
        mudar(id, { entrega_dados: { responsavel: nome } });
        return true;
      }}
      onResponderDisputa={(id) => setDisputas((l) => l.filter((d) => d.id !== id))}
    />
  );
}
