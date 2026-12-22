"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Abas } from "@/components/admin/mesaviva/shared";

export type AbaFinancas = "resumo" | "transacoes" | "conciliacao";

/** Abas da tela de Dinheiro: ficam na URL (?aba=) e levam o período junto. */
export function AbasFinancas({ lojaSlug, ativa }: { lojaSlug: string; ativa: AbaFinancas }) {
  const router = useRouter();
  const sp = useSearchParams();
  const ir = (aba: string) => {
    const p = new URLSearchParams();
    for (const k of ["de", "ate", "conta"]) {
      const v = sp.get(k);
      if (v) p.set(k, v);
    }
    if (aba !== "resumo") p.set("aba", aba);
    router.push(`/l/${lojaSlug}/gestao/financas${p.size ? `?${p.toString()}` : ""}`);
  };
  return (
    <Abas
      valor={ativa}
      onChange={ir}
      itens={[
        { valor: "resumo", rotulo: "Resumo" },
        { valor: "transacoes", rotulo: "Transações" },
        { valor: "conciliacao", rotulo: "Conciliação" },
      ]}
    />
  );
}
