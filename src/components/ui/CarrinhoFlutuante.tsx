"use client";

import Link from "next/link";
import { useCarrinho } from "@/lib/cart/cart-context";
import { useLoja } from "@/lib/loja/loja-context";
import { formatMoney } from "@/lib/format";
import { IconCart } from "@/components/icons";

/** Barra persistente acima da navegação inferior — some quando o carrinho
 * está vazio, some no /pagamento (lá o resumo já cumpre esse papel). */
export function CarrinhoFlutuante() {
  const { itens, total, quantidadeTotal } = useCarrinho();
  const { href } = useLoja();
  if (itens.length === 0) return null;

  return (
    <div className="fixed inset-x-0 bottom-[calc(68px+env(safe-area-inset-bottom))] z-20 border-t border-line bg-card/95 p-3 backdrop-blur-md lg:inset-x-auto lg:right-6 lg:bottom-6 lg:w-[360px] lg:rounded-2xl lg:border lg:shadow-xl">
      <Link
        href={href("/pagamento")}
        className="mx-auto flex h-14 w-full max-w-[640px] items-center justify-between gap-3 rounded-xl bg-orange px-4 text-white no-underline shadow-[0_14px_32px_-10px_rgba(34,30,28,.4)] transition-transform active:scale-[0.985]"
      >
        <span className="flex items-center gap-3">
          <IconCart className="h-5 w-5" />
          <span className="text-[0.95rem] font-extrabold">
            {quantidadeTotal} {quantidadeTotal === 1 ? "item" : "itens"} · {formatMoney(total)}
          </span>
        </span>
        <span className="text-[0.9rem] font-extrabold">Ver carrinho</span>
      </Link>
    </div>
  );
}
