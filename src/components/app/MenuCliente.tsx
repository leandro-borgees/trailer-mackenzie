"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { BottomNav } from "@/components/ui/BottomNav";
import { useLoja } from "@/lib/loja/loja-context";

/** O menu vive no layout da loja: assim não some enquanto a próxima tela carrega.
 * No pagamento quem decide é a própria tela (não pode cobrir o Pix). */
export function MenuCliente() {
  const pathname = usePathname();
  const { href } = useLoja();
  // o deslize entre telas precisa saber de que altura a tela antiga saiu
  useEffect(() => {
    const guardar = () => document.documentElement.style.setProperty("--mv-scroll", `${window.scrollY}px`);
    document.addEventListener("click", guardar, true);
    return () => document.removeEventListener("click", guardar, true);
  }, []);
  if (!["/cardapio", "/pedido", "/perfil"].some((p) => pathname === href(p))) return null;
  return (
    <div className="tema-cliente contents">
      <BottomNav />
    </div>
  );
}
