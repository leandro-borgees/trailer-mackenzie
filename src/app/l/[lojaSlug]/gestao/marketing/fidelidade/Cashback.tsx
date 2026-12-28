"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/shadcn/button";
import type { CashbackRegra } from "@/lib/fidelidade/cashback";
import { numeroDigitado } from "@/lib/numero";
import { createClient } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/supabase/is-configured";

export function Cashback({ lojaId, inicial }: { lojaId: string; inicial: CashbackRegra | null }) {
  const [ativa, setAtiva] = useState(inicial?.ativa ?? false);
  const [percentual, setPercentual] = useState(String(inicial?.percentual ?? 5).replace(".", ","));
  const [aviso, setAviso] = useState("");
  const router = useRouter();
  const [salvando, setSalvando] = useState(false);

  if (!inicial) return <p className="text-sm">Cashback indisponível por enquanto.</p>;

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    const p = numeroDigitado(percentual);
    if (!(p >= 0.5 && p <= 30)) return setAviso("A porcentagem vai de 0,5 a 30.");
    setSalvando(true);
    const { error } = isSupabaseConfigured
      ? await createClient().from("cashback_regras").upsert({ loja_id: lojaId, ativa, percentual: p })
      : { error: null };
    setSalvando(false);
    if (!error) router.refresh();
    setAviso(error ? "Não foi possível salvar. Tente de novo." : "Cashback salvo.");
  }

  return (
    <form onSubmit={salvar} className="max-w-xl space-y-4">
      <h2 className="text-base font-bold">Cashback</h2>
      <label className="flex min-h-11 items-center gap-3 text-sm font-semibold">
        <input type="checkbox" className="h-5 w-5 accent-(--mv-acao)" checked={ativa} onChange={(e) => setAtiva(e.target.checked)} />
        Cashback ligado
      </label>
      <label className="block text-sm font-medium">
        Volta para o cliente (%)
        <input inputMode="decimal" value={percentual} onChange={(e) => setPercentual(e.target.value)} className="mt-1 h-11 w-full rounded-md border border-admin-input bg-card px-3 tabular-nums" />
      </label>
      <p className="text-sm text-muted-foreground">Sobre os produtos pagos, em pedidos do TeiFood concluídos, de clientes com conta. O saldo não vence.</p>
      {aviso && (
        <p role="status" className="text-sm font-semibold">
          {aviso}
        </p>
      )}
      <Button type="submit" className="min-h-11" disabled={salvando}>
        {salvando ? "Salvando..." : "Salvar"}
      </Button>
    </form>
  );
}
