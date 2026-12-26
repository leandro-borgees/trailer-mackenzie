import type { ReactNode } from "react";
import Link from "next/link";
import { IconBack } from "@/components/icons";
import { cn } from "@/lib/cn";

const estiloVoltar =
  "flex h-11 w-11 flex-none items-center justify-center rounded-lg border border-line bg-card text-dark hover:bg-bege";

/** Voltar (link ou ação) e título na mesma linha; `acao` fica à direita. */
export function Topo({
  titulo,
  voltar,
  acao,
  className,
}: {
  titulo: string;
  voltar: string | (() => void);
  acao?: ReactNode;
  className?: string;
}) {
  return (
    <header className={cn("flex flex-wrap items-center gap-x-3 px-4 py-3 lg:px-6 lg:pt-6", className)}>
      {typeof voltar === "string" ? (
        <Link href={voltar} aria-label="Voltar" className={estiloVoltar}>
          <IconBack className="h-[18px] w-[18px]" />
        </Link>
      ) : (
        <button type="button" onClick={voltar} aria-label="Voltar" className={estiloVoltar}>
          <IconBack className="h-[18px] w-[18px]" />
        </button>
      )}
      {/* com letra grande o título quebra linha e a ação desce, em vez de cortar */}
      <h1 className="min-w-32 flex-1 font-display text-[1.35rem] leading-tight break-words">{titulo}</h1>
      {acao && <div className="ml-auto">{acao}</div>}
    </header>
  );
}
