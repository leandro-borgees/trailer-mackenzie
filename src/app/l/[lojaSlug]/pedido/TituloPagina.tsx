import Link from "next/link";
import { IconBack } from "@/components/icons";

/** Título das telas de pedido e perfil: voltar, título e, se precisar, uma linha de apoio. */
export function TituloPagina({ titulo, apoio, voltar }: { titulo: string; apoio?: string; voltar: string }) {
  return (
    <header className="flex items-start gap-3 px-4 pt-4 pb-4 lg:px-6 lg:pt-7 lg:pb-5">
      <Link
        href={voltar}
        transitionTypes={["mv-tras"]}
        aria-label="Voltar"
        className="flex h-11 w-11 flex-none items-center justify-center rounded-lg border border-line bg-card text-dark hover:bg-bege"
      >
        <IconBack className="h-[18px] w-[18px]" />
      </Link>
      <div className="min-w-0">
        <h1 className="font-display text-[1.55rem] leading-tight break-words lg:text-[1.75rem]">{titulo}</h1>
        {apoio && <p className="mt-0.5 text-[0.85rem] text-ink-soft">{apoio}</p>}
      </div>
    </header>
  );
}
