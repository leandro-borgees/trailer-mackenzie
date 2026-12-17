"use client";

// Quanto a loja pagou por esta entrega. Alimenta Frete e margem por região; o cliente nunca vê.
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/shadcn/button";
import { useToast } from "@/components/ui/toast/toast-context";
import { lerCustoEntrega, salvarCustoEntrega } from "@/lib/data/frete-margem-client";
import { isSupabaseConfigured } from "@/lib/supabase/is-configured";

const escrever = (n: number | null) => (n === null ? "" : n.toFixed(2).replace(".", ","));

export function CustoEntregaCampo({ lojaId, pedidoId }: { lojaId: string; pedidoId: string }) {
  const { mostrarToast } = useToast();
  const [salvo, setSalvo] = useState<number | null | undefined>(undefined);
  const [texto, setTexto] = useState("");
  const [ocupado, setOcupado] = useState(false);

  useEffect(() => {
    if (!isSupabaseConfigured) return;
    let cancelado = false;
    lerCustoEntrega(pedidoId)
      .then((v) => {
        if (cancelado) return;
        setSalvo(v);
        setTexto(escrever(v));
      })
      .catch((e) => console.error(e));
    return () => {
      cancelado = true;
    };
  }, [pedidoId]);

  if (salvo === undefined) return null;

  async function salvar() {
    const t = texto.trim();
    const n = t ? Number(t.replace(",", ".")) : null;
    if (n !== null && !(Number.isFinite(n) && n >= 0 && n <= 10000)) return mostrarToast("Informe um custo de R$ 0,00 pra cima.", "erro");
    const valor = n === null ? null : Math.round(n * 100) / 100;
    setOcupado(true);
    try {
      await salvarCustoEntrega(lojaId, pedidoId, valor);
      setSalvo(valor);
      setTexto(escrever(valor));
      mostrarToast(valor === null ? "Custo da entrega removido" : "Custo da entrega salvo");
    } catch (e) {
      console.error(e);
      mostrarToast("Não deu pra salvar o custo. Tente de novo.", "erro");
    } finally {
      setOcupado(false);
    }
  }

  return (
    <div className="rounded-lg border border-admin-border px-4 py-3">
      <label className="block text-sm font-bold" htmlFor={`custo-entrega-${pedidoId}`}>
        Custo desta entrega {salvo === null && <span className="font-semibold text-admin-muted-foreground">· pendente</span>}
      </label>
      <div className="mt-2 flex gap-2">
        <input
          id={`custo-entrega-${pedidoId}`}
          className="h-11 w-full min-w-0 rounded-md border border-admin-input bg-admin-card px-3 text-base outline-none focus-visible:ring-2 focus-visible:ring-admin-ring sm:text-sm"
          inputMode="decimal"
          placeholder="Quanto você pagou, ex.: 12,00"
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
        />
        <Button className="h-11" variant="outline" disabled={ocupado || texto === escrever(salvo)} onClick={salvar}>
          Salvar
        </Button>
      </div>
    </div>
  );
}
