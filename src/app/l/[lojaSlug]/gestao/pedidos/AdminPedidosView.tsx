"use client";

import { useMemo, useState } from "react";
import { PhoneShell } from "@/components/ui/PhoneShell";
import { AdminNav } from "@/components/ui/AdminNav";
import { AdminLogoutButton } from "@/components/ui/AdminLogoutButton";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { IconSearch } from "@/components/icons";
import { formatMoney, formatHora, formatDataHora, formatNomeItemPedido } from "@/lib/format";
import { dataSP, inicioDoDiaSPemUTC, addDias } from "@/lib/fuso";
import { baixarCSV } from "@/lib/csv";
import { cn } from "@/lib/cn";
import type { PedidoAdmin, StatusPedido } from "@/lib/types";

const metodoLabel: Record<string, string> = {
  pix: "Pix",
  debito: "Débito",
  credito: "Crédito",
};

type Filtro = "abertos" | "finalizados";
type Periodo = "hoje" | "7dias" | "30dias" | "tudo";

const periodos: { id: Periodo; label: string }[] = [
  { id: "hoje", label: "Hoje" },
  { id: "7dias", label: "7 dias" },
  { id: "30dias", label: "30 dias" },
  { id: "tudo", label: "Tudo" },
];

export function AdminPedidosView({
  nomeLoja,
  pedidos,
  onAvancar,
}: {
  nomeLoja: string;
  pedidos: PedidoAdmin[];
  onAvancar: (pedidoId: string, novoStatus: StatusPedido) => void;
}) {
  const [filtro, setFiltro] = useState<Filtro>("abertos");
  const [periodo, setPeriodo] = useState<Periodo>("hoje");
  const [busca, setBusca] = useState("");
  const [agora] = useState(() => new Date());

  const lista = useMemo(() => {
    const porStatus = pedidos.filter((p) =>
      filtro === "abertos"
        ? p.status === "recebido" || p.status === "em_preparo"
        : p.status === "finalizado" || p.status === "cancelado",
    );

    const porPeriodo =
      filtro === "abertos" || periodo === "tudo"
        ? porStatus
        : porStatus.filter((p) => {
            const dias = periodo === "hoje" ? 0 : periodo === "7dias" ? 6 : 29;
            const inicio = addDias(inicioDoDiaSPemUTC(dataSP(agora)), -dias);
            return new Date(p.criado_em) >= inicio;
          });

    const buscaNormalizada = busca.trim().toLowerCase();
    if (!buscaNormalizada) return porPeriodo;
    return porPeriodo.filter(
      (p) =>
        p.cliente_nome.toLowerCase().includes(buscaNormalizada) ||
        p.id.toLowerCase().includes(buscaNormalizada),
    );
  }, [pedidos, filtro, periodo, busca, agora]);

  function exportarCSV() {
    const linhas = [
      ["Pedido", "Cliente", "Status", "Data/Hora", "Itens", "Valor Total"],
      ...lista.map((p) => [
        p.id,
        p.cliente_nome,
        p.status,
        formatDataHora(p.criado_em),
        p.itens
          .map((i) => `${i.quantidade}x ${formatNomeItemPedido(i.nome_produto_no_momento, i.tamanho_nome)}`)
          .join(", "),
        p.valor_total.toFixed(2).replace(".", ","),
      ]),
    ];
    baixarCSV(`pedidos-trailer-erivan-${dataSP(agora)}.csv`, linhas);
  }

  return (
    <PhoneShell>
      <div className="pb-24">
        <div className="flex items-start justify-between px-5 pt-5.5 pb-1.5">
          <div>
            <h1 className="font-display text-2xl font-bold">Pedidos</h1>
            <p className="mt-0.5 text-sm text-ink-soft">{nomeLoja}</p>
          </div>
          <AdminLogoutButton />
        </div>

        <div className="flex gap-2 px-5 pt-4.5 pb-4">
          {(
            [
              { id: "abertos", label: "Em aberto" },
              { id: "finalizados", label: "Finalizados" },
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

        <div className="relative mx-5 mb-3.5">
          <IconSearch className="pointer-events-none absolute top-1/2 left-3.5 h-[18px] w-[18px] -translate-y-1/2 text-ink-soft" />
          <input
            type="text"
            placeholder="Buscar por cliente ou nº do pedido"
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            className="w-full rounded-2xl border border-transparent bg-[#F1E9DF] py-3 pr-4 pl-10.5 font-body text-[0.9rem] text-dark placeholder:text-ink-soft focus:border-orange focus:bg-white focus:outline-none"
          />
        </div>

        {filtro === "finalizados" && (
          <div className="mb-4 flex items-center justify-between gap-2 px-5">
            <div className="flex gap-1.5 rounded-full bg-[#F1E9DF] p-1">
              {periodos.map((p) => (
                <button
                  key={p.id}
                  onClick={() => setPeriodo(p.id)}
                  className={cn(
                    "rounded-full px-2.5 py-1 text-[0.72rem] font-bold",
                    periodo === p.id ? "bg-dark text-white" : "text-ink-soft",
                  )}
                >
                  {p.label}
                </button>
              ))}
            </div>
            <button
              onClick={exportarCSV}
              disabled={lista.length === 0}
              className="cartao-suave flex-none rounded-full px-3.5 py-2 text-[0.76rem] font-bold text-dark disabled:opacity-40"
            >
              Exportar CSV
            </button>
          </div>
        )}

        <div className="flex flex-col gap-3 px-5">
          {lista.length === 0 && (
            <p className="py-10 text-center text-sm text-ink-soft">
              {busca.trim()
                ? `Nenhum pedido encontrado pra "${busca.trim()}".`
                : filtro === "abertos"
                  ? "Nenhum pedido em aberto agora. Assim que chegar um pedido novo, ele aparece aqui."
                  : "Nenhum pedido finalizado nesse período."}
            </p>
          )}
          {lista.map((p) => (
            <div key={p.id} className="cartao-suave rounded-2xl p-4">
              <div className="flex items-start justify-between">
                <div>
                  <div className="text-[0.98rem] font-extrabold">
                    {p.cliente_nome} · #{p.id}
                  </div>
                  <div className="mt-0.5 text-[0.78rem] text-ink-soft">
                    {formatHora(p.criado_em)}
                    {p.pagamento_metodo && <> · {metodoLabel[p.pagamento_metodo]}</>}
                  </div>
                </div>
                <StatusBadge status={p.status} />
              </div>
              <div className="mt-2.5 text-[0.86rem] text-ink-soft">
                {p.itens
                  .map((i) => `${i.quantidade}x ${formatNomeItemPedido(i.nome_produto_no_momento, i.tamanho_nome)}`)
                  .join(", ")}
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
          className="flex-1 rounded-[10px] bg-orange py-2.5 text-[0.82rem] font-extrabold text-white shadow-[0_6px_14px_-4px_rgba(217,105,14,.5)]"
        >
          Iniciar preparo
        </button>
        <button
          onClick={() => onAvancar("cancelado")}
          className="flex-1 rounded-[10px] border border-line/70 py-2.5 text-[0.82rem] font-extrabold text-ink-soft"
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
          className="flex-1 rounded-[10px] bg-orange py-2.5 text-[0.82rem] font-extrabold text-white shadow-[0_6px_14px_-4px_rgba(217,105,14,.5)]"
        >
          Finalizar
        </button>
        <button
          onClick={() => onAvancar("cancelado")}
          className="flex-1 rounded-[10px] border border-line/70 py-2.5 text-[0.82rem] font-extrabold text-ink-soft"
        >
          Cancelar
        </button>
      </div>
    );
  }
  return null;
}
