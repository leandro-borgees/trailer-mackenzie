"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCarrinho } from "@/lib/cart/cart-context";
import { useLoja } from "@/lib/loja/loja-context";
import { IconCart, IconList, IconUser, IconHome } from "@/components/icons";
import { cn } from "@/lib/cn";

const links = [
  { path: "/cardapio", label: "Cardápio", Icon: IconHome },
  { path: "/pedido", label: "Meus pedidos", Icon: IconList },
  { path: "/perfil", label: "Perfil", Icon: IconUser },
  { path: "/pagamento", label: "Carrinho", Icon: IconCart },
];

/** Casca das telas do cliente dentro da loja: largura total no celular e barra
 * superior fixa no computador (a partir de lg, no lugar do menu inferior). */
export function LojaShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { href, loja } = useLoja();
  const { quantidadeTotal } = useCarrinho();

  return (
    <div className="min-h-dvh bg-bg">
      <div className="sticky top-0 z-30 hidden h-16 border-b border-line bg-card lg:block">
        <div className="mx-auto flex h-full max-w-[1200px] items-center justify-between gap-4 px-6">
          <Link href={href("/cardapio")} className="truncate font-display text-[1.25rem] font-bold text-dark no-underline">
            {loja.nome}
          </Link>
          <nav aria-label="Navegação principal" className="flex flex-none gap-1">
            {links.map(({ path, label, Icon }) => (
              <Link
                key={path}
                href={href(path)}
                className={cn(
                  "flex h-11 items-center gap-2 rounded-full px-4 text-[0.9rem] font-bold no-underline hover:bg-bege",
                  pathname === href(path) ? "text-orange" : "text-dark",
                )}
              >
                <Icon className="h-[18px] w-[18px]" />
                {label}
                {path === "/pagamento" && quantidadeTotal > 0 && ` (${quantidadeTotal})`}
              </Link>
            ))}
          </nav>
        </div>
      </div>
      {children}
    </div>
  );
}
