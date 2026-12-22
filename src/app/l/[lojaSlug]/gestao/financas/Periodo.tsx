"use client";

import { useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Input } from "@/components/ui/shadcn/input";
import { cn } from "@/lib/cn";
import { somarDias } from "@/lib/financas/periodo";

/** Começo usado pelo atalho "Tudo". */
export const INICIO_DE_TUDO = "2020-01-01";

/** Período único de Dinheiro: fica na URL (?de=&ate=) e vale para todas as abas. */
export function Periodo({ de, ate, hoje }: { de: string; ate: string; hoje: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const [outro, setOutro] = useState(false);
  // o que está sendo digitado só vale ao sair do campo ou no Enter (senão a navegação desfaz a cada tecla)
  const [rascunho, setRascunho] = useState({ de, ate });
  const [visto, setVisto] = useState(`${de}|${ate}`);
  if (visto !== `${de}|${ate}`) {
    setVisto(`${de}|${ate}`);
    setRascunho({ de, ate });
  }
  const atalhos: [string, string][] = [
    ["Hoje", hoje],
    ["7 dias", somarDias(hoje, -6)],
    ["30 dias", somarDias(hoje, -29)],
    ["90 dias", somarDias(hoje, -89)],
    ["Este mês", `${hoje.slice(0, 8)}01`],
    ["Tudo", INICIO_DE_TUDO],
  ];
  const atual = (ate === hoje && atalhos.find(([, inicio]) => inicio === de)?.[0]) || "Outro";
  const mudar = (novoDe: string, novoAte: string) => {
    // ano ainda pela metade no campo de data
    if (novoDe < "2000" || novoAte < "2000") return;
    const p = new URLSearchParams(sp.toString());
    p.set("de", novoDe);
    p.set("ate", novoAte);
    router.replace(`${pathname}?${p.toString()}`, { scroll: false });
  };
  const aplicar = () => {
    const { de: a, ate: b } = rascunho;
    if (a && b && a <= b && (a !== de || b !== ate)) mudar(a, b);
  };
  const campo = (rotulo: string, chave: "de" | "ate") => (
    <label className="grid flex-1 gap-0.5 text-xs font-semibold text-admin-muted-foreground">
      {rotulo}
      <Input
        type="date"
        value={rascunho[chave]}
        onChange={(e) => setRascunho((r) => ({ ...r, [chave]: e.target.value }))}
        onBlur={aplicar}
        onKeyDown={(e) => e.key === "Enter" && aplicar()}
      />
    </label>
  );
  return (
    <div className="flex flex-wrap items-center gap-2">
      {/* quebra em linhas no celular, pra "Tudo" e "Outro" não ficarem escondidos */}
      <div role="group" aria-label="Período" className="flex flex-wrap gap-1 rounded-xl bg-admin-muted p-1">
        {[...atalhos.map(([r]) => r), "Outro"].map((r) => (
          <button
            key={r}
            type="button"
            aria-pressed={r === (outro ? "Outro" : atual)}
            onClick={() => {
              const atalho = atalhos.find(([nome]) => nome === r);
              setOutro(!atalho);
              if (atalho) mudar(atalho[1], hoje);
            }}
            className={cn(
              "min-h-11 whitespace-nowrap sm:min-h-9 rounded-lg px-3 text-sm font-bold",
              r === (outro ? "Outro" : atual) ? "bg-admin-foreground text-admin-card" : "text-admin-muted-foreground hover:text-admin-foreground",
            )}
          >
            {r}
          </button>
        ))}
      </div>
      {(outro || atual === "Outro") && (
        <div className="flex w-full gap-2 sm:w-auto">
          {campo("De", "de")}
          {campo("Até", "ate")}
        </div>
      )}
    </div>
  );
}
