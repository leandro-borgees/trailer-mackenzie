"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { CircleUserRound, ReceiptText, ShoppingBag, UtensilsCrossed } from "lucide-react";
import { useState } from "react";
import { MenuCurvo } from "@/components/app/MenuCurvo";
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
  const rota = paths.findIndex(({ path }) => pathname === href(path));
  // a curva anda no toque, sem esperar a próxima tela chegar
  const [toque, setToque] = useState<{ de: string; para: number } | null>(null);
  // o toque só vale até a tela mudar; guardado, ele voltaria a valer no "voltar"
  if (toque && toque.de !== pathname) setToque(null);
  const atual = toque?.de === pathname ? toque.para : rota;
  const IconeAtivo = paths[atual]?.Icon;

  return (
    <nav
      aria-label="Navegação"
      className="mv-menu-inferior pointer-events-none fixed inset-x-0 bottom-0 z-20 px-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] lg:hidden"
    >
      <div className="pointer-events-auto relative mx-auto grid max-w-[480px] grid-cols-4">
        <MenuCurvo menu="cliente" total={paths.length} ativa={atual}>
          {IconeAtivo && <IconeAtivo className="size-6" strokeWidth={2.3} />}
        </MenuCurvo>
        {paths.map(({ path, label, Icon }, i) => {
          const destino = href(path);
          const ativo = i === atual;
          return (
            <Link
              key={path}
              href={destino}
              aria-current={pathname === destino ? "page" : undefined}
              aria-label={label}
              data-ativo={ativo || undefined}
              onClick={() => setToque({ de: pathname, para: i })}
              transitionTypes={tipoDaTroca(rota, i)}
              className="mv-menu-item relative flex h-16 min-w-0 items-center justify-center no-underline"
            >
              <span data-alvo-carrinho={path === "/pagamento" ? "" : undefined} className="relative flex h-7 w-12 items-center justify-center">
                <Icon className={cn("size-6 transition-opacity duration-200", ativo && "opacity-0")} strokeWidth={1.8} />
                {path === "/pagamento" && !ativo && quantidadeTotal > 0 && (
                  <span
                    key={quantidadeTotal}
                    className={cn(
                      "mv-pula absolute -top-1 right-0 z-10 flex h-[1.125rem] min-w-[1.125rem] items-center justify-center rounded-full border-2 px-1 text-xs font-extrabold",
                      "mv-menu-selo",
                    )}
                  >
                    {quantidadeTotal}
                  </span>
                )}
              </span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
