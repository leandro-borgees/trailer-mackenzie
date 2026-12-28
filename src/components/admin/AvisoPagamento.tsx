"use client";

import Link from "next/link";
import { AlertTriangle } from "lucide-react";
import { usePathname } from "next/navigation";

/** Faixa no painel enquanto a loja não tem pagamento configurado (o cliente não consegue pedir). */
export function AvisoPagamento({ lojaSlug }: { lojaSlug: string }) {
  const destino = `/l/${lojaSlug}/gestao/pagamentos`;
  if (usePathname() === destino) return null;

  return (
    <div role="status" className="flex flex-wrap items-center justify-between gap-2 bg-sit-preparo-suave px-3 py-2 text-sm font-semibold text-sit-preparo sm:px-5">
      <span className="flex min-w-0 flex-1 items-center gap-2">
        <AlertTriangle className="size-4 shrink-0" aria-hidden />
        Sua loja ainda não recebe pedidos pelo TeiFood: falta configurar o pagamento.
      </span>
      <Link href={destino} className="flex min-h-9 flex-none items-center rounded-lg border border-current px-3 font-bold">
        Configurar
      </Link>
    </div>
  );
}
