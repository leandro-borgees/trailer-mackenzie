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
