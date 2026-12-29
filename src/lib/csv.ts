function escaparCampoCSV(campo: string): string {
  if (/[";\n]/.test(campo)) {
    return `"${campo.replace(/"/g, '""')}"`;
  }
  return campo;
}

/** Ponto e vírgula como separador (não vírgula) — é o que o Excel em pt-BR espera. */
export function baixarCSV(nomeArquivo: string, linhas: string[][]) {
  const conteudo = linhas.map((linha) => linha.map(escaparCampoCSV).join(";")).join("\r\n");
  const blob = new Blob(["﻿" + conteudo], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = nomeArquivo;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

// Leitor de CSV simples (vírgula ou ponto-e-vírgula, aspas pra campo com vírgula/quebra de linha).
// Usado pra importação em lote (clientes, cardápio): nada daqui toca banco, só texto -> linhas.
export function lerCsv(texto: string): string[][] {
  const linhas: string[][] = [];
  let campo = "";
  let linha: string[] = [];
  let dentroAspas = false;
  const s = texto.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (dentroAspas) {
      if (c === '"' && s[i + 1] === '"') {
        campo += '"';
        i++;
      } else if (c === '"') {
        dentroAspas = false;
      } else {
        campo += c;
      }
      continue;
    }
    if (c === '"') {
      dentroAspas = true;
    } else if (c === "," || c === ";") {
      linha.push(campo);
      campo = "";
    } else if (c === "\n") {
      linha.push(campo);
      linhas.push(linha);
      linha = [];
      campo = "";
    } else {
      campo += c;
    }
  }
  if (campo !== "" || linha.length > 0) {
    linha.push(campo);
    linhas.push(linha);
  }
  return linhas.filter((l) => l.some((c) => c.trim() !== ""));
}

export function normalizarCabecalho(s: string): string {
  return s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase();
}

/** Acha, pra cada chave lógica, o índice da coluna do cabeçalho cujo nome bate com um dos
 * `colunas[chave]` aceitos (sem acento/maiúsculo/minúsculo). -1 quando não encontra. */
export function indicesDeCabecalho<K extends string>(cabecalhoBruto: string[], colunas: Record<K, string[]>): Record<K, number> {
  const cabecalho = cabecalhoBruto.map(normalizarCabecalho);
  const indices = {} as Record<K, number>;
  for (const chave of Object.keys(colunas) as K[]) {
    const aceitos = colunas[chave].map(normalizarCabecalho);
    indices[chave] = cabecalho.findIndex((c) => aceitos.includes(c));
  }
  return indices;
}

/** Monta uma linha por objeto a partir de linhas de dados (sem cabeçalho) e um índice de coluna
 * por chave lógica (-1 ou ausente = coluna não existe nesse arquivo, fica string vazia). */
export function linhasPorIndice<K extends string>(linhasDeDados: string[][], indices: Partial<Record<K, number>>): Record<K, string>[] {
  const chaves = Object.keys(indices) as K[];
  return linhasDeDados.map((l) => {
    const obj = {} as Record<K, string>;
    for (const chave of chaves) {
      const i = indices[chave];
      obj[chave] = i != null && i >= 0 ? (l[i] ?? "").trim() : "";
    }
    return obj;
  });
}

/** Lê um CSV com cabeçalho e devolve uma linha por objeto, pelas colunas nomeadas em `colunas`
 * (chave lógica -> um ou mais nomes de cabeçalho aceitos, sem acento/maiúsculo/minúsculo). */
export function lerCsvComCabecalho<K extends string>(texto: string, colunas: Record<K, string[]>): Record<K, string>[] {
  const linhas = lerCsv(texto);
  if (linhas.length === 0) return [];
  const indices = indicesDeCabecalho(linhas[0], colunas);
  return linhasPorIndice(linhas.slice(1), indices);
}
