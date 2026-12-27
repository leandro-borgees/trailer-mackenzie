"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { CircleUserRound, ReceiptText, ShoppingBag, UtensilsCrossed } from "lucide-react";
import { PilulaMenu } from "@/components/app/PilulaMenu";
import { tipoDaTroca } from "@/lib/app/troca";
import { useCarrinho } from "@/lib/cart/cart-context";
import { useLoja } from "@/lib/loja/loja-context";
import { cn } from "@/lib/cn";

const paths = [
  { path: "/cardapio", label: "Cardápio", Icon: UtensilsCrossed },
  { path: "/pedido", label: "Pedidos", Icon: ReceiptText },
  { path: "/pagamento", label: "Carrinho", Icon: ShoppingBag },
  { path: "/perfil", label: "Perfil", Icon: CircleUserRound },
];

export function BottomNav() {
  const pathname = usePathname();
  const { quantidadeTotal } = useCarrinho();
  const { href } = useLoja();
  const atual = paths.findIndex(({ path }) => pathname === href(path));

  return (
    <nav
      aria-label="Navegação"
      className="mv-menu-inferior fixed inset-x-0 bottom-0 z-20 rounded-t-3xl border-t border-line bg-card px-2 pt-1.5 pb-[calc(8px+env(safe-area-inset-bottom))] shadow-[0_-6px_24px_rgba(74,44,29,.10)] lg:hidden"
    >
      <div className="relative mx-auto grid max-w-[640px] grid-cols-4">
        <PilulaMenu menu="cliente" total={paths.length} ativa={atual} className="bg-acao-suave" />
        {paths.map(({ path, label, Icon }, i) => {
          const destino = href(path);
          const ativo = pathname === destino;
          return (
            <Link
              key={path}
              href={destino}
              aria-current={ativo ? "page" : undefined}
              transitionTypes={tipoDaTroca(atual, i)}
              className={cn(
                "relative flex min-h-14 min-w-0 flex-col items-center justify-center gap-0.5 text-xs no-underline",
                ativo ? "font-extrabold text-navy" : "font-bold text-ink-soft",
              )}
            >
              <span data-alvo-carrinho={path === "/pagamento" ? "" : undefined} className={cn("relative flex h-7 w-12 items-center justify-center", ativo && "mv-pula")}>
                <Icon className={cn("size-[1.4rem]", ativo && "fill-mostarda/45")} strokeWidth={ativo ? 2.3 : 1.8} />
                {path === "/pagamento" && quantidadeTotal > 0 && (
                  <span
                    key={quantidadeTotal}
                    className={cn(
                      "mv-pula absolute -top-1 right-0 flex h-[1.125rem] min-w-[1.125rem] items-center justify-center rounded-full border-2 px-1 text-xs font-extrabold",
                      "border-card bg-acao text-white",
                    )}
                  >
                    {quantidadeTotal}
                  </span>
                )}
              </span>
              {/* trava o tamanho pela largura da tela: com letra grande "Cardápio" não é cortado */}
              <span className="max-w-full truncate text-[min(0.75rem,3.8vw)]">{label}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
