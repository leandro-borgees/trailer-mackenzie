"use client";

// Lê um CSV de importação tentando primeiro o cabeçalho esperado (nomes/aliases conhecidos); se
// faltar alguma coluna OBRIGATÓRIA, pede pra IA identificar pelo nome da coluna e pelos dados de
// exemplo (`/api/importacao/mapear-colunas`), sem exigir que o lojista renomeie o arquivo. Se nem a
// IA conseguir, devolve um erro em português dizendo como deveria ser o cabeçalho.

import { indicesDeCabecalho, lerCsv, linhasPorIndice } from "@/lib/csv";

export interface ColunaDef {
  aliases: string[];
  descricao: string;
  obrigatoria?: boolean;
}

export async function lerCsvInteligente<K extends string>(
  slug: string,
  texto: string,
  colunas: Record<K, ColunaDef>,
): Promise<{ linhas: Record<K, string>[]; erro?: string }> {
  const todas = lerCsv(texto);
  if (todas.length === 0) return { linhas: [], erro: "Arquivo vazio." };
  const [cabecalhoBruto, ...dados] = todas;
  const chaves = Object.keys(colunas) as K[];

  const aliases = {} as Record<K, string[]>;
  for (const k of chaves) aliases[k] = colunas[k].aliases;
  const indices = indicesDeCabecalho(cabecalhoBruto, aliases);
  const obrigatorias = chaves.filter((k) => colunas[k].obrigatoria);

  if (obrigatorias.some((k) => indices[k] < 0)) {
    try {
      const resp = await fetch("/api/importacao/mapear-colunas", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          slug,
          cabecalho: cabecalhoBruto,
          amostras: dados.slice(0, 6),
          colunas: chaves.map((k) => ({ chave: k, descricao: colunas[k].descricao, obrigatoria: colunas[k].obrigatoria })),
        }),
      });
      if (!resp.ok) {
        const msg = (await resp.json().catch(() => null))?.error;
        return { linhas: [], erro: msg || "Não reconheci as colunas desse arquivo. Confira o cabeçalho conforme o modelo." };
      }
      const { mapa, avisos } = (await resp.json()) as { mapa: Record<string, number | null>; avisos: string[] };
      for (const k of chaves) {
        if (indices[k] < 0 && typeof mapa[k] === "number") indices[k] = mapa[k] as number;
      }
      const aindaFaltam = obrigatorias.filter((k) => indices[k] < 0);
      if (aindaFaltam.length > 0) {
        return { linhas: [], erro: avisos.length ? avisos.join(" ") : `Não encontrei a(s) coluna(s) obrigatória(s): ${aindaFaltam.join(", ")}.` };
      }
    } catch {
      return { linhas: [], erro: "Não consegui identificar as colunas desse arquivo (sem conexão). Confira o cabeçalho conforme o modelo." };
    }
  }

  return { linhas: linhasPorIndice(dados, indices) };
}
