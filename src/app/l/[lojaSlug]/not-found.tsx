"use client";

import Link from "next/link";
import { LojaShell } from "@/components/ui/LojaShell";
import { botaoPrincipal } from "@/components/cliente/botoes";
import { useLoja } from "@/lib/loja/loja-context";

export default function NaoEncontrado() {
  const { href } = useLoja();
  return (
    <LojaShell>
      <div className="flex min-h-[calc(100dvh-4rem)] flex-col lg:min-h-[calc(100dvh-72px)] items-center justify-center px-7 text-center">
        <h1 className="font-display text-2xl font-bold text-dark">Página não encontrada</h1>
        <p className="mt-2 text-[0.9rem] text-ink-soft">Esse endereço não existe ou não está mais disponível.</p>
        <Link href={href("/cardapio")} className={`${botaoPrincipal} mt-6`}>
          Ver cardápio
        </Link>
      </div>
    </LojaShell>
  );
}
