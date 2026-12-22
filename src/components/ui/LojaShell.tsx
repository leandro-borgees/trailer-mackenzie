"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCarrinho } from "@/lib/cart/cart-context";
import { useLoja } from "@/lib/loja/loja-context";
import { IconCart, IconList, IconUser, IconHome } from "@/components/icons";
import { useCarrinhoPago } from "@/components/cliente/useCarrinhoPago";
import { MarcaLoja } from "@/components/cliente/Marca";
import { cn } from "@/lib/cn";

const links = [
  { path: "/cardapio", label: "Cardápio", Icon: IconHome },
  { path: "/pedido", label: "Meus pedidos", Icon: IconList },
  { path: "/pagamento", label: "Carrinho", Icon: IconCart },
  { path: "/perfil", label: "Perfil", Icon: IconUser },
];

/** Casca das telas do cliente dentro da loja: largura total no celular e barra
 * superior fixa no computador (a partir de lg, no lugar do menu inferior). */
export function LojaShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { href, loja } = useLoja();
  const { quantidadeTotal } = useCarrinho();
  useCarrinhoPago();

  return (
    <div className="tema-cliente min-h-dvh">
      <div className="sticky top-0 z-30 hidden h-16 border-b border-line bg-card lg:block">
        <div className="mx-auto flex h-full max-w-[1200px] items-center justify-between gap-4 px-6">
          <Link href={href("/cardapio")} className="flex min-w-0 items-center gap-3 text-dark no-underline">
            <MarcaLoja nome={loja.nome} />
            <span className="truncate font-display text-[1.15rem]">{loja.nome}</span>
          </Link>
          <nav aria-label="Navegação principal" className="flex flex-none gap-1">
            {links.map(({ path, label, Icon }) => {
              const ativo = pathname === href(path);
              return (
                <Link
                  key={path}
                  href={href(path)}
                  aria-current={ativo ? "page" : undefined}
                  className={cn(
                    "flex h-11 items-center gap-2 rounded-full px-4 text-[0.9rem] font-bold no-underline",
                    ativo ? "bg-grafite text-white" : "text-dark hover:bg-bege",
                  )}
                >
                  <Icon className="h-[18px] w-[18px]" />
                  {label}
                  {path === "/pagamento" && quantidadeTotal > 0 && (
                    <span
                      className={cn(
                        "min-w-6 rounded-full px-1.5 text-center text-[0.75rem] leading-6 font-extrabold",
                        ativo ? "bg-white text-dark" : "bg-acao text-white",
                      )}
                    >
                      {quantidadeTotal}
                    </span>
                  )}
                </Link>
              );
            })}
          </nav>
        </div>
      </div>
      {children}
    </div>
  );
}
