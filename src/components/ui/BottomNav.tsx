"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { IconCart, IconHome, IconList, IconUser } from "@/components/icons";
import { useCarrinho } from "@/lib/cart/cart-context";
import { useLoja } from "@/lib/loja/loja-context";
import { cn } from "@/lib/cn";

const paths = [
  { path: "/cardapio", label: "Início", Icon: IconHome },
  { path: "/perfil", label: "Perfil", Icon: IconUser },
  { path: "/pagamento", label: "Carrinho", Icon: IconCart },
  { path: "/pedido", label: "Meus pedidos", Icon: IconList },
];

export function BottomNav() {
  const pathname = usePathname();
  const { quantidadeTotal } = useCarrinho();
  const { href } = useLoja();

  return (
    <div className="fixed inset-x-0 bottom-0 z-10 mx-auto flex max-w-[430px] justify-around rounded-t-3xl bg-orange px-2.5 pt-3.5 pb-[calc(14px+env(safe-area-inset-bottom))] shadow-[0_-10px_28px_-4px_rgba(217,105,14,.4)] sm:absolute">
      {paths.map(({ path, label, Icon }) => {
        const destino = href(path);
        const ativo = pathname === destino;
        return (
          <Link
            key={path}
            href={destino}
            aria-label={label}
            className={cn("relative flex flex-col items-center gap-1.5 text-white", ativo ? "opacity-100" : "opacity-75")}
          >
            <span className="relative flex">
              <Icon className="h-[22px] w-[22px]" />
              {path === "/pagamento" && quantidadeTotal > 0 && (
                <span className="absolute -top-1.5 -right-2 flex h-4 min-w-4 items-center justify-center rounded-full bg-dark px-[3px] text-[0.62rem] font-extrabold text-white">
                  {quantidadeTotal}
                </span>
              )}
            </span>
            <span className={cn("h-1 w-1 rounded-full bg-white transition-opacity", ativo ? "opacity-100" : "opacity-0")} />
          </Link>
        );
      })}
    </div>
  );
}
