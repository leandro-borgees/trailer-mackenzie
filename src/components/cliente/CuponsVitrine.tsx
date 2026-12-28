"use client";

import { useEffect, useState } from "react";
import { Ticket } from "lucide-react";
import { textoDoCupom, type Cupom } from "@/lib/fidelidade/calculo";
import { formatMoney } from "@/lib/format";
import { cn } from "@/lib/cn";
import { modoDemo } from "@/lib/mock/demo/modo";

/** Cupons da loja no cardápio. Um toque guarda o código, e o pagamento já abre com ele. */
export function CuponsVitrine({ lojaId }: { lojaId: string }) {
  const [cupons, setCupons] = useState<Cupom[]>([]);
  const [pego, setPego] = useState("");
  const [cashback, setCashback] = useState<number | null>(null);

  useEffect(() => {
    try {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- lê o aparelho depois da hidratação
      setPego(sessionStorage.getItem(`cupom-codigo:${lojaId}`) ?? "");
    } catch {}
    if (modoDemo) {
      setCashback(5);
      return setCupons([{ id: "demo-frete", codigo: "FRETEGRATIS", tipo: "frete", valor: 0, minimo: 40, expira_em: "2099-01-01" }]);
    }
    fetch(`/api/cupom?lojaId=${lojaId}`)
      .then(async (r) => {
        if (!r.ok) return;
        const d = await r.json();
        setCupons(d.cupons ?? []);
        setCashback(d.cashback ?? null);
      })
      .catch(() => {});
  }, [lojaId]);

  if (cupons.length === 0 && !cashback) return null;
  return (
    <ul aria-label="Cupons" className="mx-auto flex w-full max-w-[720px] gap-2 overflow-x-auto px-4 pt-3 lg:max-w-[1120px] lg:px-6">
      {cashback && (
        <li className="flex min-h-14 flex-none items-center rounded-mv border-2 border-mostarda bg-mostarda/15 px-3 text-[0.9rem] font-extrabold">
          {String(cashback).replace(".", ",")}% de volta em cashback
        </li>
      )}
      {cupons.map((c) => (
        <li key={c.id} className="flex-none">
          <button
            type="button"
            aria-pressed={pego === c.codigo}
            onClick={() => {
              sessionStorage.setItem(`cupom-codigo:${lojaId}`, c.codigo!);
              setPego(c.codigo!);
            }}
            className={cn("flex min-h-14 items-center gap-2.5 rounded-mv border-2 border-dashed border-mostarda bg-card px-3 text-left", pego === c.codigo && "border-solid bg-mostarda/15")}
          >
            <Ticket aria-hidden className="size-5 flex-none" />
            <span>
              <span className="block text-[0.9rem] font-extrabold">{textoDoCupom(c, formatMoney)}</span>
              <span className="block text-[0.78rem] text-ink-soft">
                {pego === c.codigo ? "Guardado" : c.codigo}
                {c.minimo > 0 ? ` · a partir de ${formatMoney(c.minimo)}` : ""}
              </span>
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}
