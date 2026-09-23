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
    <div className="fixed inset-x-0 bottom-[calc(84px+env(safe-area-inset-bottom))] z-20 mx-auto flex max-w-[430px] justify-center px-5 sm:absolute">
      <Link
        href={href("/pagamento")}
        className="flex w-full items-center justify-between gap-3 rounded-2xl bg-dark px-4.5 py-3.5 text-white shadow-[0_14px_30px_-8px_rgba(0,0,0,.45)] transition-transform active:scale-[0.985]"
      >
        <span className="flex items-center gap-2.5">
          <span className="relative flex h-9 w-9 flex-none items-center justify-center rounded-full bg-orange">
            <IconCart className="h-[18px] w-[18px]" />
            <span className="absolute -top-1.5 -right-1.5 flex h-4.5 min-w-4.5 items-center justify-center rounded-full bg-white px-1 text-[0.62rem] font-extrabold text-dark">
              {quantidadeTotal}
            </span>
          </span>
          <span className="text-[0.86rem] font-bold">
            {quantidadeTotal} {quantidadeTotal === 1 ? "item" : "itens"}
          </span>
        </span>
        <span className="flex items-center gap-1.5 text-[0.9rem] font-extrabold">
          {formatMoney(total)}
          <span className="text-[0.78rem] font-bold text-white/70">Ver carrinho →</span>
        </span>
      </Link>
    </div>
  );
}
