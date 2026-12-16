"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

/** Faixa no painel enquanto a loja não tem pagamento configurado (o cliente não consegue pedir). */
export function AvisoPagamento({ lojaSlug }: { lojaSlug: string }) {
  const destino = `/l/${lojaSlug}/gestao/pagamentos`;
  if (usePathname() === destino) return null;

  return (
    <div
      role="status"
      className="fixed inset-x-3 bottom-24 z-40 mx-auto flex max-w-xl items-center justify-between gap-3 rounded-xl bg-[#7c1c1c] px-4 py-3 text-[0.82rem] text-white shadow-lg md:bottom-5"
    >
      <span>Sua loja ainda não recebe pedidos pelo site: falta configurar o pagamento.</span>
      <Link href={destino} className="flex-none rounded-lg bg-white px-3 py-1.5 font-bold text-[#7c1c1c]">
        Configurar
      </Link>
    </div>
  );
}
