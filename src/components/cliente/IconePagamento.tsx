// Pix e vales com o logo da marca (public/pagamentos, só para indicar o que a loja aceita); o resto é desenho próprio.
import type { FormaNaEntrega } from "@/lib/pagamento/na-entrega";
import { cn } from "@/lib/cn";

type Forma = FormaNaEntrega | "pix" | "cartao";

const LOGOS: Partial<Record<Forma, string>> = {
  pix: "/pagamentos/pix.svg",
  vr_alelo: "/pagamentos/alelo.svg",
  va_alelo: "/pagamentos/alelo.svg",
  vr_pluxee: "/pagamentos/pluxee.svg",
  va_pluxee: "/pagamentos/pluxee.svg",
  ticket: "/pagamentos/ticket.png",
};

export function IconePagamento({ forma, className }: { forma: Forma; className?: string }) {
  const logo = LOGOS[forma];
  // fundo branco fixo: os logos são desenhados para fundo claro
  if (logo)
    return (
      <span aria-hidden className={cn("flex h-9 w-11 flex-none items-center justify-center overflow-hidden rounded-lg bg-white", className)}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={logo} alt="" className={cn("max-h-full max-w-full object-contain", forma === "ticket" && "scale-125")} />
      </span>
    );
  // cartão online: um cartão desenhado, com o mesmo peso visual do logo do Pix
  if (forma === "cartao")
    return (
      <span aria-hidden className={cn("flex h-9 w-11 flex-none items-center justify-center", className)}>
        <svg viewBox="0 0 44 30" className="h-full w-full drop-shadow-sm">
          <rect width="44" height="30" rx="5" fill="var(--color-navy)" />
          <path d="M44 9C33 12 27 22 26 30h13a5 5 0 0 0 5-5Z" fill="var(--color-mostarda)" opacity="0.35" />
          <rect x="5" y="8" width="10" height="7.5" rx="1.8" fill="var(--color-mostarda)" />
          <path d="M5 22h3.5M11 22h3.5M17 22h3.5M23 22h3.5" stroke="#fff" strokeWidth="2" strokeLinecap="round" />
          <path d="M20 8.5q3 3.2 0 6.4M23.5 7q4.6 4.7 0 9.4" stroke="#fff" strokeWidth="1.4" strokeLinecap="round" fill="none" opacity="0.8" />
        </svg>
      </span>
    );
  return (
    <span aria-hidden className={cn("flex h-9 w-11 flex-none flex-col items-center justify-center rounded-lg bg-acao-suave text-navy", className)}>
        <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          {forma === "dinheiro" ? (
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
    </span>
  );
}
