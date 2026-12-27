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

/** Casca das telas do cliente dentro da loja: cabeçalho claro (só a marca no celular,
 * onde a navegação é o menu inferior; fixo e com os links a partir de lg). */
export function LojaShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { href, loja } = useLoja();
  const { quantidadeTotal } = useCarrinho();
  useCarrinhoPago();

  return (
    <div className="tema-cliente min-h-dvh">
      <div className="mv-topo-loja mv-navy bg-mv-topo z-30 text-navy lg:sticky lg:top-0">
        <div className="mx-auto flex h-16 max-w-[1120px] items-center justify-between gap-4 px-4 lg:h-[72px] lg:px-6">
          <Link href={href("/cardapio")} className="flex min-h-11 min-w-0 items-center gap-3 text-navy no-underline">
            <MarcaLoja nome={loja.nome} className="border-line" />
            <span className="truncate font-display text-[1.2rem]">{loja.nome}</span>
          </Link>
          <nav aria-label="Navegação principal" className="hidden flex-none gap-1 lg:flex">
            {links.map(({ path, label, Icon }) => {
              const ativo = pathname === href(path);
              return (
                <Link
                  key={path}
                  href={href(path)}
                  aria-current={ativo ? "page" : undefined}
                  className={cn(
                    "flex h-11 items-center gap-2 rounded-lg px-4 text-[0.9rem] font-bold text-navy no-underline",
                    ativo ? "bg-mv-ativo !text-white" : "hover:bg-bege",
                  )}
                >
                  <Icon className="h-[18px] w-[18px]" />
                  {label}
                  {path === "/pagamento" && quantidadeTotal > 0 && (
                    <span className={cn("min-w-6 rounded-full px-1.5 text-center text-[0.75rem] leading-6 font-extrabold", ativo ? "bg-mostarda text-navy" : "bg-navy text-white")}>
                      {quantidadeTotal}
                    </span>
                  )}
                </Link>
              );
            })}
          </nav>
        </div>
      </div>
      {/* só opacidade: transform aqui deslocaria as barras fixas durante a animação */}
      <div className="mv-chega">{children}</div>
    </div>
  );
}
