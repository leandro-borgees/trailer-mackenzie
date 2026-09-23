import Link from "next/link";
import { Utensils } from "lucide-react";

export function Wordmark({ claro = false }: { claro?: boolean }) {
  return (
    <span className="flex items-center gap-3">
      <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-orange text-white">
        <Utensils className="h-5 w-5" />
      </span>
      <span className={`font-body text-[1.25rem] font-extrabold ${claro ? "text-white" : "text-dark"}`}>
        Mesa<span className="text-orange">Viva</span>
      </span>
    </span>
  );
}

/** Cabeçalho do site de venda (comerciante). "Assinar agora" leva à seção de
 * planos enquanto o checkout de assinatura não existe. */
export function SiteHeader() {
  return (
    <header className="absolute inset-x-0 top-0 z-30 border-b border-line/70 bg-bg/90 backdrop-blur-md">
      <div className="mx-auto flex h-20 max-w-6xl items-center justify-between px-5 sm:px-8">
        <Link href="/mesaviva" aria-label="MesaViva — início" className="no-underline">
          <Wordmark />
        </Link>
        <div className="flex items-center gap-2 sm:gap-3">
          <Link
            href="/mesaviva/entrar"
            className="flex h-11 items-center rounded-lg px-3 text-[0.95rem] font-bold text-dark no-underline sm:px-5"
          >
            Entrar
          </Link>
          <Link
            href="/mesaviva#planos"
            className="flex h-11 items-center rounded-lg bg-orange px-4 text-[0.95rem] font-bold text-white no-underline active:bg-orange-deep sm:px-5"
          >
            Assinar agora
          </Link>
        </div>
      </div>
    </header>
  );
}
