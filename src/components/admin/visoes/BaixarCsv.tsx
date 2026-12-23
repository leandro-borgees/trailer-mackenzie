"use client";

/** CSV com ";" e BOM (abre direto no Excel em português). Texto que começa como fórmula é neutralizado. */
export function BaixarCsv({ nome, linhas }: { nome: string; linhas: (string | number)[][] }) {
  function baixar() {
    const celula = (v: string | number) => {
      let t = String(v);
      if (typeof v === "string" && /^[=+\-@\t]/.test(t)) t = `'${t}`;
      return /[";\r\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
    };
    const url = URL.createObjectURL(new Blob(["﻿" + linhas.map((l) => l.map(celula).join(";")).join("\r\n")], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `${nome}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }
  return (
    <button type="button" onClick={baixar} className="min-h-11 rounded-lg border border-admin-border bg-admin-card px-4 text-sm font-bold hover:bg-admin-muted">
      Exportar CSV
    </button>
  );
}
