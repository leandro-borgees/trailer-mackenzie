"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/shadcn/button";
import { cn } from "@/lib/cn";
import type { Aviso } from "@/lib/assistente/avisos";

// cor = urgência: agora, hoje, quando der
const COR = ["bg-sit-erro", "bg-mostarda", "bg-sit-pronto"] as const;
const QUANDO = ["Agora", "Hoje", "Quando der"] as const;

export function ListaAvisos({ lojaSlug }: { lojaSlug: string }) {
  const [lista, setLista] = useState<Aviso[] | null>(null);
  const [falhou, setFalhou] = useState(false);

  const buscar = useCallback(async () => {
    setFalhou(false);
    try {
      const r = await fetch(`/api/avisos?loja=${encodeURIComponent(lojaSlug)}`, { cache: "no-store" });
      if (!r.ok) throw new Error();
      setLista(((await r.json()) as { avisos: Aviso[] }).avisos);
    } catch {
      setFalhou(true);
    }
  }, [lojaSlug]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- leitura inicial
    void buscar();
  }, [buscar]);

  const cartao = "rounded-2xl border border-admin-border bg-admin-card shadow-(--mv-sombra)";
  if (falhou)
    return (
      <div role="alert" className={cn(cartao, "flex flex-wrap items-center justify-between gap-3 p-5")}>
        <p className="text-sm font-bold">Não foi possível carregar os avisos.</p>
        <Button variant="outline" onClick={buscar}>Tentar de novo</Button>
      </div>
    );
  if (!lista) return <p role="status" className="text-sm text-admin-muted-foreground">Carregando...</p>;
  if (lista.length === 0) return <p className={cn(cartao, "p-5 text-sm font-bold")}>Tudo em ordem. Nenhum aviso agora. <a href="../gestao" className="underline">Voltar ao Início</a></p>;

  return (
    <ul className={cn(cartao, "divide-y divide-admin-border px-4")}>
      {lista.map((a) => (
        <li key={a.id}>
          <Link href={a.acao?.href ?? `/l/${lojaSlug}/gestao`} className="flex min-h-16 items-center gap-3 py-3 text-admin-foreground no-underline">
            <span className={cn("size-2.5 flex-none rounded-full", COR[a.prioridade])} aria-hidden />
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-bold">{a.texto}</span>
              <span className="block text-xs text-admin-muted-foreground">
                {QUANDO[a.prioridade]}
                {a.acao ? ` · ${a.acao.rotulo}` : ""}
              </span>
            </span>
            <ChevronRight className="size-5 flex-none text-admin-muted-foreground" aria-hidden />
          </Link>
        </li>
      ))}
    </ul>
  );
}
