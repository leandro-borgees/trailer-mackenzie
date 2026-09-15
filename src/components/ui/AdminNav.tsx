"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { IconCard, IconChart, IconGrid, IconList } from "@/components/icons";
import { cn } from "@/lib/cn";

const links = [
  { href: "/gestao", label: "Dashboard", Icon: IconChart },
  { href: "/gestao/pedidos", label: "Pedidos", Icon: IconList },
  { href: "/gestao/cardapio", label: "Cardápio", Icon: IconGrid },
  { href: "/gestao/pagamentos", label: "Pagamentos", Icon: IconCard },
];

export function AdminNav() {
  const pathname = usePathname();

  return (
    <div className="fixed inset-x-0 bottom-0 z-10 mx-auto flex max-w-[430px] justify-around rounded-t-3xl bg-dark px-2.5 pt-3 pb-[calc(10px+env(safe-area-inset-bottom))] shadow-[0_-8px_28px_rgba(0,0,0,.22)] sm:absolute">
      {links.map(({ href, label, Icon }) => {
        const ativo = pathname === href;
        return (
          <Link
            key={href}
            href={href}
            className={cn(
              "flex flex-col items-center gap-1 px-3 text-white transition-opacity",
              ativo ? "opacity-100" : "opacity-55",
            )}
          >
            <span
              className={cn(
                "flex h-8 w-11 items-center justify-center rounded-full transition-colors",
                ativo && "bg-orange",
              )}
            >
              <Icon className="h-5 w-5" />
            </span>
            <span className="text-[0.66rem] font-bold">{label}</span>
          </Link>
        );
      })}
    </div>
  );
}
