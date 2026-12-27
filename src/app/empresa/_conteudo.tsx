// Páginas institucionais da empresa (dona do app na Meta): valem pra todos os sistemas, não só o TeiFood.
import Link from "next/link";
import type { ReactNode } from "react";

export const EMPRESA = {
  nome: "Leandro Borges Tecnologia",
  cnpj: "69.285.669/0001-73",
  email: "leandro_borgees@hotmail.com",
  whatsapp: "+55 11 94314-1599",
  whatsappLink: "https://wa.me/5511943141599",
};

export function Contato() {
  return (
    <>
      e-mail <a className="font-semibold underline" href={`mailto:${EMPRESA.email}`}>{EMPRESA.email}</a> ou WhatsApp{" "}
      <a className="font-semibold underline" href={EMPRESA.whatsappLink}>{EMPRESA.whatsapp}</a>
    </>
  );
}

export function Secao({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <section className="space-y-3">
      <h2 className="text-xl font-bold text-admin-foreground">{titulo}</h2>
      {children}
    </section>
  );
}

export const lista = "list-disc space-y-2 pl-5";

export function PaginaEmpresa({ titulo, atualizado, children }: { titulo: string; atualizado?: string; children: ReactNode }) {
  return (
    <div className="admin-theme flex min-h-screen flex-col bg-admin-background text-admin-foreground">
      <header className="border-b border-admin-border px-6 py-5">
        <div className="mx-auto max-w-3xl">
          <Link href="/empresa" className="font-bold">{EMPRESA.nome}</Link>
        </div>
      </header>
      <main className="mx-auto w-full max-w-3xl flex-1 px-6 py-12">
        <h1 className="text-3xl font-bold sm:text-4xl">{titulo}</h1>
        {atualizado && <p className="mt-2 text-sm text-admin-muted-foreground">Atualizado em {atualizado}</p>}
        <div className="mt-10 space-y-9 leading-7 text-admin-muted-foreground">{children}</div>
      </main>
      <footer className="border-t border-admin-border px-6 py-6 text-sm text-admin-muted-foreground">
        <div className="mx-auto flex max-w-3xl flex-wrap justify-between gap-3">
          <span>{EMPRESA.nome} · CNPJ {EMPRESA.cnpj}</span>
          <nav className="flex flex-wrap gap-4">
            <Link href="/empresa/privacidade" className="underline">Privacidade</Link>
            <Link href="/empresa/termos" className="underline">Termos</Link>
            <Link href="/empresa/exclusao-de-dados" className="underline">Exclusão de dados</Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}
