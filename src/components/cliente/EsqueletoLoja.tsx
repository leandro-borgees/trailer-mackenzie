"use client";

import { LojaShell } from "@/components/ui/LojaShell";

/** Enquanto a próxima tela da loja busca os dados: o topo continua no lugar, o símbolo pula e os
 * blocos brilham. */
export function EsqueletoLoja({ formato = "lista" }: { formato?: "lista" | "detalhe" }) {
  const bloco = "mv-brilho rounded-mv";
  return (
    <LojaShell>
      <div role="status" aria-label="Carregando" className="mx-auto w-full max-w-[640px] px-4 pt-5 lg:max-w-[720px]">
        <div aria-hidden className="mv-carregando">
          {/* eslint-disable-next-line @next/next/no-img-element -- tem de aparecer na hora, sem carregamento */}
          <img src="/marca/marca.webp" alt="" />
          <span />
        </div>
        <div aria-hidden className="mt-4 space-y-3">
          <div className={`${bloco} h-8 w-48`} />
          {formato === "detalhe" && <div className={`${bloco} h-44`} />}
          {Array.from({ length: formato === "detalhe" ? 2 : 3 }, (_, i) => (
            <div key={i} className={`${bloco} h-24`} />
          ))}
        </div>
      </div>
    </LojaShell>
  );
}
