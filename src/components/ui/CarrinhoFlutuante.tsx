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
    <div className="pointer-events-none fixed inset-x-0 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-20 px-3 pb-1 lg:hidden">
      <div className="mv-entrou pointer-events-auto mx-auto flex w-full max-w-[720px] flex-wrap items-center justify-between gap-x-3 gap-y-2 rounded-mv border border-line bg-card p-2.5 pl-4 shadow-[0_6px_20px_rgba(74,44,29,.18)]">
        <p key={quantidadeTotal} className="mv-pula text-[0.95rem] font-extrabold whitespace-nowrap">
          {quantidadeTotal} {quantidadeTotal === 1 ? "item" : "itens"} · {formatMoney(total)}
        </p>
        <Link
          href={href("/pagamento")}
          transitionTypes={["mv-frente"]}
          className="bg-mv-primario text-botao-texto flex min-h-11 flex-auto items-center justify-center rounded-lg sm:flex-none px-5 text-[0.9rem] font-extrabold no-underline"
        >
          Ver carrinho
        </Link>
      </div>
    </div>
  );
}
