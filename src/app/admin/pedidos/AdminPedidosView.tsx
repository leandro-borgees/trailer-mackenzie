"use client";

import { useState } from "react";
import { PhoneShell } from "@/components/ui/PhoneShell";
import { AdminNav } from "@/components/ui/AdminNav";
import { AdminLogoutButton } from "@/components/ui/AdminLogoutButton";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { formatMoney, formatHora } from "@/lib/format";
import { cn } from "@/lib/cn";
import type { PedidoAdmin, StatusPedido } from "@/lib/types";

type Filtro = "abertos" | "finalizados";

export function AdminPedidosView({
  pedidos,
  onAvancar,
}: {
  pedidos: PedidoAdmin[];
  onAvancar: (pedidoId: string, novoStatus: StatusPedido) => void;
}) {
  const [filtro, setFiltro] = useState<Filtro>("abertos");

  const lista = pedidos.filter((p) =>
    filtro === "abertos"
      ? p.status === "recebido" || p.status === "em_preparo"
      : p.status === "finalizado" || p.status === "cancelado",
  );

  return (
    <PhoneShell>
      <div className="pb-24">
        <div className="flex items-start justify-between px-5 pt-5.5 pb-1.5">
          <div>
            <h1 className="font-display text-2xl font-bold">Pedidos</h1>
            <p className="mt-0.5 text-sm text-ink-soft">Trailer do Erivan · Vila Mackenzie</p>
          </div>
          <AdminLogoutButton />
        </div>

        <div className="flex gap-2 px-5 pt-4.5 pb-4">
          {(
            [
              { id: "abertos", label: "Em aberto" },
              { id: "finalizados", label: "Finalizados hoje" },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              onClick={() => setFiltro(tab.id)}
              className={cn(
                "flex-1 rounded-full py-2.5 text-[0.86rem] font-bold",
                filtro === tab.id ? "bg-dark text-white" : "bg-[#F1E9DF] text-ink-soft",
              )}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex flex-col gap-3 px-5">
          {lista.length === 0 && (
            <p className="py-10 text-center text-sm text-ink-soft">Nenhum pedido aqui no momento.</p>
          )}
          {lista.map((p) => (
            <div key={p.id} className="rounded-2xl border-[1.5px] border-line p-4">
              <div className="flex items-start justify-between">
                <div>
                  <div className="text-[0.98rem] font-extrabold">
                    {p.cliente_nome} · #{p.id}
                  </div>
                  <div className="mt-0.5 text-[0.78rem] text-ink-soft">{formatHora(p.criado_em)}</div>
                </div>
                <StatusBadge status={p.status} />
              </div>
              <div className="mt-2.5 text-[0.86rem] text-ink-soft">
                {p.itens.map((i) => `${i.quantidade}x ${i.nome_produto_no_momento}`).join(", ")}
              </div>
              <div className="mt-2 text-[0.95rem] font-extrabold">{formatMoney(p.valor_total)}</div>
              <Acoes status={p.status} onAvancar={(novo) => onAvancar(p.id, novo)} />
            </div>
          ))}
        </div>
      </div>
      <AdminNav />
    </PhoneShell>
  );
}

function Acoes({
  status,
  onAvancar,
}: {
  status: StatusPedido;
  onAvancar: (novo: StatusPedido) => void;
}) {
  if (status === "recebido") {
    return (
      <div className="mt-3.5 flex gap-2">
        <button
          onClick={() => onAvancar("em_preparo")}
          className="flex-1 rounded-[10px] bg-orange py-2.5 text-[0.82rem] font-extrabold text-white"
        >
          Iniciar preparo
        </button>
        <button
          onClick={() => onAvancar("cancelado")}
          className="flex-1 rounded-[10px] border-[1.5px] border-line py-2.5 text-[0.82rem] font-extrabold text-ink-soft"
        >
          Cancelar
        </button>
      </div>
    );
  }
  if (status === "em_preparo") {
    return (
      <div className="mt-3.5 flex gap-2">
        <button
          onClick={() => onAvancar("finalizado")}
          className="flex-1 rounded-[10px] bg-orange py-2.5 text-[0.82rem] font-extrabold text-white"
        >
          Finalizar
        </button>
        <button
          onClick={() => onAvancar("cancelado")}
          className="flex-1 rounded-[10px] border-[1.5px] border-line py-2.5 text-[0.82rem] font-extrabold text-ink-soft"
        >
          Cancelar
        </button>
      </div>
    );
  }
  return null;
}
