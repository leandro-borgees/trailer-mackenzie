"use client";

import { useState, type CSSProperties, type InputHTMLAttributes, type ReactNode } from "react";
import { Topo } from "@/components/cliente/Topo";
import { FeitoComMesaViva, MarcaLoja } from "@/components/cliente/Marca";
import { campoTexto, cartao } from "@/components/cliente/botoes";
import { derivarTema, temaCssVars } from "@/lib/loja/cores";
import { cn } from "@/lib/cn";
import type { Loja } from "@/lib/types";

/** Moldura de entrar e criar conta do cliente: capa na cor da loja, voltar e um cartão. */
export function TelaConta({ loja, titulo, voltar, children }: { loja: Loja | null; titulo: string; voltar: string; children: ReactNode }) {
  const estilo = temaCssVars(derivarTema(loja?.cor_primaria ?? "#111216")) as CSSProperties;
  return (
    <div className="tema-cliente flex min-h-dvh flex-col" style={estilo}>
      <span aria-hidden className="block h-1.5 bg-loja" />
      <div className="mx-auto w-full max-w-[452px] pb-10 lg:my-auto">
        <Topo titulo={titulo} voltar={voltar} />
        <main className="px-4">
          <div className={cn(cartao, "p-5")}>
            {loja && (
              <div className="mb-5 flex items-center gap-3">
                <MarcaLoja nome={loja.nome} />
                <p className="min-w-0 truncate font-extrabold">{loja.nome}</p>
              </div>
            )}
            {children}
          </div>
          <FeitoComMesaViva className="pt-6" />
        </main>
      </div>
    </div>
  );
}

export function CampoConta({
  label,
  id,
  type = "text",
  onChange,
  ...props
}: Omit<InputHTMLAttributes<HTMLInputElement>, "onChange"> & { label: string; id: string; onChange: (v: string) => void }) {
  const [mostrar, setMostrar] = useState(false);
  const senha = type === "password";
  return (
    <div className="mb-4">
      <label htmlFor={id} className="mb-1.5 block text-[0.85rem] font-bold">
        {label}
      </label>
      <div className="relative">
        <input
          id={id}
          type={senha && mostrar ? "text" : type}
          onChange={(e) => onChange(e.target.value)}
          className={cn(campoTexto, senha && "pr-24")}
          {...props}
        />
        {senha && (
          <button
            type="button"
            onClick={() => setMostrar((v) => !v)}
            aria-pressed={mostrar}
            className="absolute top-0.5 right-0.5 h-11 rounded-full px-3 text-[0.82rem] font-extrabold text-acao"
          >
            {mostrar ? "Ocultar" : "Mostrar"}
          </button>
        )}
      </div>
    </div>
  );
}
