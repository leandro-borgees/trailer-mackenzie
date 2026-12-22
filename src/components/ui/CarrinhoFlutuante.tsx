"use client";

import Link from "next/link";
import { useCarrinho } from "@/lib/cart/cart-context";
import { useLoja } from "@/lib/loja/loja-context";
import { formatMoney } from "@/lib/format";

/** Barra do carrinho acima do menu inferior (só no celular; no computador o
 * cardápio tem o carrinho em coluna própria). */
export function CarrinhoFlutuante() {
  const { itens, total, quantidadeTotal } = useCarrinho();
  const { href } = useLoja();
  if (itens.length === 0) return null;

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-[calc(68px+env(safe-area-inset-bottom))] z-20 px-3 pb-1 lg:hidden">
      <Link
        href={href("/pagamento")}
        className="pointer-events-auto mx-auto flex h-14 w-full max-w-[640px] items-center justify-between gap-3 rounded-full bg-grafite pr-5 pl-3 text-white no-underline shadow-[0_10px_24px_rgba(0,0,0,.2)]"
      >
        <span className="flex items-center gap-3 text-[0.95rem] font-extrabold">
          <span className="flex h-8 min-w-8 items-center justify-center rounded-full bg-white px-1.5 text-dark">{quantidadeTotal}</span>
          Ver carrinho
        </span>
        <span className="text-[1.05rem] font-extrabold">{formatMoney(total)}</span>
      </Link>
    </div>
  );
}
