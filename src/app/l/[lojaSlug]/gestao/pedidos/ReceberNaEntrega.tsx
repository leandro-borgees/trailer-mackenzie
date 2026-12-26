"use client";

import { useState } from "react";
import { Banknote, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/shadcn/button";
import { formatMoney } from "@/lib/format";
import { textoCobrar } from "@/lib/pagamento/na-entrega";
import { FORMAS_NA_ENTREGA } from "@/lib/pagamento/na-entrega";
import { createClient } from "@/lib/supabase/client";
import { modoDemo } from "@/lib/mock/demo/modo";
import type { PedidoAdmin } from "@/lib/types";

/** Pedido a receber: quanto cobrar e o registro do recebimento (só depois disso conta como venda). */
export function ReceberNaEntrega({ pedido }: { pedido: PedidoAdmin }) {
  const [forma, setForma] = useState<string>(pedido.pagamento_metodo ?? "dinheiro");
  const [estado, setEstado] = useState<{ enviando?: boolean; erro?: string; recebido?: string }>({});
  const aceito = pedido.status !== "recebido";

  async function registrar() {
    setEstado({ enviando: true });
    if (modoDemo) return setEstado({ recebido: "Recebimento registrado (demonstração)." });
    const { data, error } = await createClient().rpc("pedido_registrar_recebimento", { p_id: pedido.id, p_forma: forma });
    if (error) return setEstado({ erro: error.message });
    setEstado({ recebido: data === false ? "Recebido. O caixa está fechado: este valor não entrou no caixa." : "Recebimento registrado." });
  }

  if (estado.recebido) return <p role="status" className="rounded-lg bg-admin-muted px-4 py-3 text-sm font-extrabold">{estado.recebido}</p>;

  if (!pedido.recebimento_pendente) return null;

  return (
    <div className="space-y-2 rounded-lg border-2 border-admin-destructive px-4 py-3">
      <p className="text-base font-extrabold text-admin-destructive tabular-nums">
        {textoCobrar(pedido.valor_total, pedido.pagamento_metodo, pedido.troco_para, formatMoney)}
      </p>
      {aceito ? (
        <div className="flex flex-wrap items-end gap-2">
          <label className="min-w-40 flex-1 text-xs font-bold text-admin-muted-foreground">
            Recebido em
            <select value={forma} onChange={(e) => setForma(e.target.value)} className="mt-1 block min-h-11 w-full rounded-lg border border-admin-border bg-admin-card px-2 text-sm font-bold text-admin-foreground">
              {FORMAS_NA_ENTREGA.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.rotulo}
                </option>
              ))}
            </select>
          </label>
          <Button className="min-h-11 font-extrabold" disabled={estado.enviando} onClick={registrar}>
            {estado.enviando ? <Loader2 className="animate-spin" /> : <Banknote />}
            Registrar recebimento
          </Button>
        </div>
      ) : (
        <p className="text-sm text-admin-muted-foreground">Aceite o pedido para começar o preparo.</p>
      )}
      {estado.erro && <p role="alert" className="text-sm font-bold text-admin-destructive">{estado.erro}</p>}
    </div>
  );
}
