"use client";

import { useState } from "react";
import { estrelas, type ResumoAvaliacoes } from "@/lib/avaliacoes/tipos";

export function NotasDaLoja({ resumo }: { resumo: ResumoAvaliacoes }) {
  const [aberto, setAberto] = useState(false);
  const media = Number(resumo.media ?? 0);
  return (
    <div>
      <button type="button" onClick={() => setAberto((v) => !v)} aria-expanded={aberto} className="flex min-h-11 items-center gap-2 text-[0.85rem] font-extrabold text-navy">
        <span aria-hidden className="text-loja-texto">{estrelas(media)}</span>
        <span className="underline underline-offset-4">
          {media.toLocaleString("pt-BR", { minimumFractionDigits: 1 })} de 5 · {resumo.total} {resumo.total === 1 ? "avaliação" : "avaliações"}
        </span>
      </button>
      {aberto && (
        <ul className="max-h-80 divide-y divide-line overflow-y-auto">
          {resumo.itens.map((a, i) => (
            <li key={i} className="py-2.5 text-[0.85rem]">
              <p className="font-extrabold">
                {a.nome} <span className="text-loja-texto" aria-label={`${a.nota} de 5`}>{estrelas(a.nota)}</span>
              </p>
              {a.comentario && <p className="break-words text-ink-soft">{a.comentario}</p>}
              <p className="text-[0.75rem] text-ink-soft">{new Date(a.criado_em).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })}</p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
