import Link from "next/link";
import type { ReactNode } from "react";
import { Panel } from "@/components/admin/mesaviva/shared";
import { cn } from "@/lib/cn";

export function Bloco({ titulo, detalhe, acao, children, className }: { titulo: string; detalhe?: ReactNode; acao?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <Panel className={cn("min-w-0 p-4 md:p-5", className)}>
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 className="text-lg font-extrabold">{titulo}</h2>
        {acao}
        {detalhe && <p className="w-full text-sm text-admin-muted-foreground">{detalhe}</p>}
      </div>
      {children}
    </Panel>
  );
}

export function Vazio({ children }: { children: ReactNode }) {
  return <p className="rounded-lg bg-admin-muted p-4 text-sm text-admin-muted-foreground">{children}</p>;
}

export function Linha({ href, titulo, detalhe, fim, erro, acao }: { href?: string; titulo: ReactNode; detalhe?: ReactNode; fim?: ReactNode; erro?: boolean; /** botão fora do link */ acao?: ReactNode }) {
  const corpo = (
    <>
      <span className="min-w-40 flex-1 basis-0">
        <span className="block font-bold">{titulo}</span>
        {detalhe && <span className="block text-sm text-admin-muted-foreground">{detalhe}</span>}
      </span>
      {fim && <span className={cn("ml-auto max-w-full text-right text-sm font-bold tabular-nums", erro && "text-sit-erro")}>{fim}</span>}
    </>
  );
  const cls = "flex min-h-14 flex-wrap items-center gap-x-4 gap-y-1 py-2.5";
  return (
    <li>
      {href ? (
        <Link href={href} className={cn(cls, "-mx-2 rounded-lg px-2 no-underline hover:bg-admin-muted")}>
          {corpo}
        </Link>
      ) : (
        <div className={cls}>{corpo}</div>
      )}
      {acao && <div className="flex justify-end pb-2.5">{acao}</div>}
    </li>
  );
}

export const listaCls = "divide-y divide-admin-border";

/** Filtro por link (fica na URL, funciona sem JavaScript). */
export function Chips({ itens, ativo }: { itens: { id: string; rotulo: ReactNode; href: string }[]; ativo: string }) {
  return (
    <nav className="flex flex-wrap gap-2" aria-label="Filtro">
      {itens.map((i) => (
        <Link
          key={i.id}
          href={i.href}
          aria-current={i.id === ativo ? "true" : undefined}
          className={cn("flex min-h-11 items-center rounded-full border-[1.5px] border-admin-border px-4 text-sm font-bold no-underline md:min-h-10", i.id === ativo ? "border-navy bg-destaque-suave text-navy" : "bg-admin-card hover:bg-admin-muted")}
        >
          {i.rotulo}
        </Link>
      ))}
    </nav>
  );
}
