"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { IconCart, IconHome, IconList, IconUser } from "@/components/icons";
import { useCarrinho } from "@/lib/cart/cart-context";
import { useLoja } from "@/lib/loja/loja-context";
import { cn } from "@/lib/cn";

const paths = [
  { path: "/cardapio", label: "Cardápio", Icon: IconHome },
  { path: "/pedido", label: "Pedidos", Icon: IconList },
  { path: "/pagamento", label: "Carrinho", Icon: IconCart },
  { path: "/perfil", label: "Perfil", Icon: IconUser },
];

export function BottomNav() {
  const pathname = usePathname();
  const { quantidadeTotal } = useCarrinho();
  const { href } = useLoja();

  return (
    <nav
      aria-label="Navegação"
      className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-card px-2 pt-1.5 pb-[calc(8px+env(safe-area-inset-bottom))] lg:hidden"
    >
      <div className="mx-auto flex max-w-[640px] justify-around">
        {paths.map(({ path, label, Icon }) => {
          const destino = href(path);
          const ativo = pathname === destino;
          return (
            <Link
              key={path}
              href={destino}
              aria-current={ativo ? "page" : undefined}
              className={cn(
                "flex min-h-12 min-w-16 flex-col items-center justify-center gap-0.5 text-[0.7rem] no-underline",
                ativo ? "font-extrabold text-dark" : "font-bold text-ink-soft",
              )}
            >
              <span className={cn("relative flex h-7 w-12 items-center justify-center rounded-full", ativo && "bg-grafite text-white")}>
                <Icon className="h-5 w-5" />
                {path === "/pagamento" && quantidadeTotal > 0 && (
                  <span
                    className={cn(
                      "absolute -top-1 right-0 flex h-[18px] min-w-[18px] items-center justify-center rounded-full border-2 px-1 text-[0.62rem] font-extrabold",
                      ativo ? "border-grafite bg-white text-dark" : "border-card bg-acao text-white",
                    )}
                  >
                    {quantidadeTotal}
                  </span>
                )}
              </span>
              <span>{label}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
