"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { IconCard, IconChart, IconGrid, IconList, IconPalette } from "@/components/icons";
import { useLoja } from "@/lib/loja/loja-context";
import { cn } from "@/lib/cn";

const paths = [
  { path: "/gestao", label: "Dashboard", Icon: IconChart },
  { path: "/gestao/pedidos", label: "Pedidos", Icon: IconList },
  { path: "/gestao/cardapio", label: "Cardápio", Icon: IconGrid },
  { path: "/gestao/pagamentos", label: "Pagamentos", Icon: IconCard },
  { path: "/gestao/loja", label: "Loja", Icon: IconPalette },
];

export function AdminNav() {
  const pathname = usePathname();
  const { href } = useLoja();

  return (
    <div className="fixed inset-x-0 bottom-0 z-10 mx-auto flex max-w-[430px] justify-around rounded-t-3xl bg-dark px-2.5 pt-3 pb-[calc(10px+env(safe-area-inset-bottom))] shadow-[0_-8px_28px_rgba(0,0,0,.22)] sm:absolute">
      {paths.map(({ path, label, Icon }) => {
        const destino = href(path);
        const ativo = pathname === destino;
        return (
          <Link
            key={path}
            href={destino}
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
