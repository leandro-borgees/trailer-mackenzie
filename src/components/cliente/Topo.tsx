import type { ReactNode } from "react";
import Link from "next/link";
import { IconBack } from "@/components/icons";
import { cn } from "@/lib/cn";

const estiloVoltar =
  "flex h-11 w-11 flex-none items-center justify-center rounded-full border border-line bg-card text-dark hover:bg-bege";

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
    <header className={cn("flex items-center gap-3 px-4 py-3 lg:px-6 lg:pt-6", className)}>
      {typeof voltar === "string" ? (
        <Link href={voltar} aria-label="Voltar" className={estiloVoltar}>
          <IconBack className="h-[18px] w-[18px]" />
        </Link>
      ) : (
        <button type="button" onClick={voltar} aria-label="Voltar" className={estiloVoltar}>
          <IconBack className="h-[18px] w-[18px]" />
        </button>
      )}
      <h1 className="min-w-0 flex-1 truncate font-display text-[1.35rem] leading-tight">{titulo}</h1>
      {acao}
    </header>
  );
}
