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

/** Lê um CSV com cabeçalho e devolve uma linha por objeto, pelas colunas nomeadas em `colunas`
 * (chave lógica -> um ou mais nomes de cabeçalho aceitos, sem acento/maiúsculo/minúsculo). */
export function lerCsvComCabecalho<K extends string>(texto: string, colunas: Record<K, string[]>): Record<K, string>[] {
  const linhas = lerCsv(texto);
  if (linhas.length === 0) return [];
  const normalizar = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase();
  const cabecalho = linhas[0].map(normalizar);
  const indices = {} as Record<K, number>;
  for (const chave of Object.keys(colunas) as K[]) {
    const aceitos = colunas[chave].map(normalizar);
    indices[chave] = cabecalho.findIndex((c) => aceitos.includes(c));
  }
  return linhas.slice(1).map((l) => {
    const obj = {} as Record<K, string>;
    for (const chave of Object.keys(colunas) as K[]) {
      const i = indices[chave];
      obj[chave] = i >= 0 ? (l[i] ?? "").trim() : "";
    }
    return obj;
  });
}
