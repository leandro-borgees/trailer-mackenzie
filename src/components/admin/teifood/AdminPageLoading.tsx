"use client";

import { AppShell } from "./app-shell";
import { useGestao } from "./gestao-context";
import { Esqueleto } from "./shared";

export type FormaDoEsqueleto = "painel" | "quadro" | "tabela";

/** Loading de navegação da Gestão (loading.tsx): o menu e o topo de verdade, com o esqueleto no
 * lugar do conteúdo. Assim nada pula quando a tela chega. */
export function AdminPageLoading({ forma = "painel" }: { forma?: FormaDoEsqueleto }) {
  const gestao = useGestao();
  const corpo = (
    <div role="status" aria-label="Carregando" className="space-y-4">
      <Esqueleto className="h-9 w-56" />
      {forma === "painel" && (
        <>
          <div className="grid grid-cols-2 gap-2 sm:gap-4 xl:grid-cols-4">
            {[0, 1, 2, 3].map((i) => <Esqueleto key={i} className="h-28" />)}
          </div>
          <div className="grid gap-4 xl:grid-cols-[minmax(0,1.8fr)_minmax(0,1fr)]">
            <Esqueleto className="h-72" />
            <Esqueleto className="h-72" />
          </div>
        </>
      )}
      {forma === "quadro" && (
        <>
          <Esqueleto className="h-11" />
          <div className="grid gap-3 lg:grid-cols-5">
            {[0, 1, 2, 3, 4].map((i) => <Esqueleto key={i} className={i ? "hidden h-96 lg:block" : "h-96"} />)}
          </div>
        </>
      )}
      {forma === "tabela" && (
        <>
          <Esqueleto className="h-11" />
          <div className="space-y-2">
            {[0, 1, 2, 3, 4, 5, 6].map((i) => <Esqueleto key={i} className="h-12" />)}
          </div>
        </>
      )}
    </div>
  );
  if (!gestao) return <div className="admin-theme min-h-screen p-6">{corpo}</div>;
  return (
    <AppShell lojaSlug={gestao.lojaSlug} nomeLoja={gestao.nomeLoja}>
      {corpo}
    </AppShell>
  );
}
