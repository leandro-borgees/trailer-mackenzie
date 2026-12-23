"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";

export const campo = "h-11 w-full rounded-lg border border-admin-input bg-admin-card px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-admin-ring";

export function Campo({ rotulo, children, className }: { rotulo: string; children: React.ReactNode; className?: string }) {
  return (
    <label className={`block ${className ?? ""}`}>
      <span className="mb-1.5 block text-sm font-bold">{rotulo}</span>
      {children}
    </label>
  );
}

/** Roda uma gravação, mostra o erro e recarrega os dados. Na demonstração não grava nada. */
export function useGravar(demo: boolean) {
  const router = useRouter();
  const [ocupado, iniciar] = useTransition();
  const [enviando, setEnviando] = useState(false);
  const [aviso, setAviso] = useState("");
  async function gravar(acao: () => Promise<void>, ok: string): Promise<boolean> {
    if (demo) {
      setAviso("Demonstração: nada é gravado.");
      return false;
    }
    setEnviando(true);
    setAviso("");
    try {
      await acao();
      setAviso(ok);
      iniciar(() => router.refresh());
      return true;
    } catch (e) {
      setAviso(e instanceof Error ? e.message : "Não foi possível salvar.");
      return false;
    } finally {
      setEnviando(false);
    }
  }
  const mensagem = aviso && (
    <p role="status" className="rounded-lg bg-admin-muted p-3 text-sm font-bold">
      {aviso}
    </p>
  );
  return { gravar, ocupado: ocupado || enviando, mensagem };
}
