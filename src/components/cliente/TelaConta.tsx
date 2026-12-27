"use client";

import type { CSSProperties, InputHTMLAttributes, ReactNode } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { MarcaLoja } from "@/components/cliente/Marca";
import { PasswordInput } from "@/components/marketing/PasswordInput";
import { AuthShell, linkConta, tituloConta } from "@/components/ui/AuthShell";
import { Input } from "@/components/ui/shadcn/input";
import { derivarTema, temaCssVars } from "@/lib/loja/cores";
import type { Loja } from "@/lib/types";

/** Moldura de entrar e criar conta do cliente: a mesma das telas de conta, com a
 * loja (marca e cor dela) e o "voltar" dentro do cartão. */
export function TelaConta({ loja, titulo, subtitulo, voltar, children }: { loja: Loja | null; titulo: string; subtitulo: string; voltar: string; children: ReactNode }) {
  const estilo = temaCssVars(derivarTema(loja?.cor_primaria ?? "#4a2c1d")) as CSSProperties;
  return (
    <AuthShell>
      <div style={estilo} className="mv-conta">
        <Link href={voltar} className={`${linkConta} -mt-2 mb-2 no-underline`}>
          <ArrowLeft className="size-4" /> Voltar
        </Link>
        {loja && (
          <div className="mb-5 flex items-center gap-3">
            <MarcaLoja nome={loja.nome} />
            <p className="min-w-0 truncate font-extrabold">{loja.nome}</p>
          </div>
        )}
        <h1 className={tituloConta}>{titulo}</h1>
        <p className="mt-2 mb-6 text-admin-muted-foreground">{subtitulo}</p>
        {children}
      </div>
    </AuthShell>
  );
}

export function CampoConta({
  label,
  id,
  type = "text",
  onChange,
  ...props
}: Omit<InputHTMLAttributes<HTMLInputElement>, "onChange"> & { label: string; id: string; onChange: (v: string) => void }) {
  return (
    <div className="mb-4">
      <label htmlFor={id} className="block text-[13px] font-bold">
        {label}
      </label>
      {type === "password" ? (
        <PasswordInput id={id} placeholder="••••••••" autoComplete={props.autoComplete ?? "current-password"} value={String(props.value ?? "")} onChange={onChange} />
      ) : (
        <Input id={id} type={type} onChange={(e) => onChange(e.target.value)} className="mt-2 h-12 rounded-lg text-base" {...props} />
      )}
    </div>
  );
}
