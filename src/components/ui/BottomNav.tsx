"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { IconCart, IconHome, IconList, IconUser } from "@/components/icons";
import { useCarrinho } from "@/lib/cart/cart-context";
import { useLoja } from "@/lib/loja/loja-context";
import { cn } from "@/lib/cn";

const paths = [
  { path: "/cardapio", label: "Cardápio", Icon: IconHome },
  { path: "/perfil", label: "Perfil", Icon: IconUser },
  { path: "/pagamento", label: "Carrinho", Icon: IconCart },
  { path: "/pedido", label: "Pedidos", Icon: IconList },
];

export function BottomNav() {
  const pathname = usePathname();
  const { quantidadeTotal } = useCarrinho();
  const { href } = useLoja();

  return (
    <nav
      aria-label="Navegação"
      className="fixed inset-x-0 bottom-0 z-10 border-t border-line bg-card/95 px-2.5 pt-2 pb-[calc(10px+env(safe-area-inset-bottom))] backdrop-blur-md lg:hidden"
    >
      <div className="mx-auto flex max-w-[640px] justify-around">
      {paths.map(({ path, label, Icon }) => {
        const destino = href(path);
        const ativo = pathname === destino;
        return (
          <Link
            key={path}
            href={destino}
            aria-label={label}
            className={cn(
              "relative flex min-h-12 min-w-16 flex-col items-center justify-center gap-1 text-[0.68rem] font-bold no-underline transition-colors",
              ativo ? "text-orange" : "text-ink-soft",
            )}
          >
            <span className="relative flex">
              <Icon className="h-[22px] w-[22px]" />
              {path === "/pagamento" && quantidadeTotal > 0 && (
                <span className="absolute -top-1.5 -right-2.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-orange px-[3px] text-[0.62rem] font-extrabold text-white">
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
