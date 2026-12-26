// Ícones próprios das formas de pagamento. Os vales levam o nome da bandeira escrito (sem logo oficial).
import type { FormaNaEntrega } from "@/lib/pagamento/na-entrega";
import { cn } from "@/lib/cn";

type Forma = FormaNaEntrega | "pix" | "cartao";

const VALES: Partial<Record<Forma, [string, string]>> = {
  vr_alelo: ["VR", "alelo"],
  va_alelo: ["VA", "alelo"],
  vr_pluxee: ["VR", "pluxee"],
  va_pluxee: ["VA", "pluxee"],
  ticket: ["", "ticket"],
};

export function IconePagamento({ forma, className }: { forma: Forma; className?: string }) {
  const vale = VALES[forma];
  return (
    <span aria-hidden className={cn("flex h-9 w-11 flex-none flex-col items-center justify-center rounded-lg bg-acao-suave text-sit-entrega", className)}>
      {vale ? (
        <>
          {vale[0] && <span className="text-[0.72rem] leading-none font-extrabold">{vale[0]}</span>}
          <span className="text-[0.62rem] leading-tight font-bold">{vale[1]}</span>
        </>
      ) : (
        <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          {forma === "pix" ? (
            <path d="M12 2.8 15.4 6.2 12 9.6 8.6 6.2ZM12 14.4l3.4 3.4-3.4 3.4-3.4-3.4ZM6.2 8.6 9.6 12l-3.4 3.4L2.8 12ZM17.8 8.6l3.4 3.4-3.4 3.4-3.4-3.4Z" />
          ) : forma === "dinheiro" ? (
            <>
              <rect x="2.5" y="6" width="19" height="12" rx="2" />
              <circle cx="12" cy="12" r="2.8" />
              <path d="M6 9.5v5M18 9.5v5" />
            </>
          ) : forma === "debito_entrega" || forma === "credito_entrega" ? (
            <>
              <rect x="6" y="2.5" width="12" height="19" rx="2" />
              <path d="M9 6h6v4H9zM9.5 14h.01M12 14h.01M14.5 14h.01M9.5 17h.01M12 17h.01M14.5 17h.01" />
            </>
          ) : (
            <>
              <rect x="2.5" y="5" width="19" height="14" rx="2.5" />
              <path d="M2.5 9.5h19M6 15h4" />
            </>
          )}
        </svg>
      )}
    </span>
  );
}
