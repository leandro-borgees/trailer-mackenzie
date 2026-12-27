"use client";

import { useEffect, useState } from "react";
import { botaoSecundario, campoTexto } from "@/components/cliente/botoes";
import { modoDemo } from "@/lib/mock/demo/modo";
import { cn } from "@/lib/cn";
import type { Cupom } from "@/lib/fidelidade/calculo";

export function CampoCupom({ lojaId, aplicado, onChange }: { lojaId: string; aplicado: Cupom | null; onChange: (c: Cupom | null) => void }) {
  const [aberto, setAberto] = useState(false);
  const [codigo, setCodigo] = useState("");
  const [buscando, setBuscando] = useState(false);
  const [erro, setErro] = useState("");
  const chave = `cupom-codigo:${lojaId}`;

  // o código sobrevive a recarregar a página (senão nasce um segundo pedido com outro total)
  useEffect(() => {
    const salvo = sessionStorage.getItem(chave);
    if (!salvo || aplicado || modoDemo) return;
    fetch("/api/cupom", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ lojaId, codigo: salvo }) })
      .then(async (r) => {
        if (r.ok) return onChange((await r.json()).cupom);
        // sem login o código fica guardado pra depois de entrar
        if (r.status === 404) sessionStorage.removeItem(chave);
      })
      .catch(() => {});
    // só ao abrir
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chave]);

  async function aplicar(e: React.FormEvent) {
    e.preventDefault();
    const c = codigo.trim().toUpperCase();
    if (!c) return;
    setErro("");
    if (modoDemo) return onChange({ id: "demo-codigo", codigo: c, percentual: true, valor: 10, minimo: 0, expira_em: "2099-01-01" });
    setBuscando(true);
    try {
      const r = await fetch("/api/cupom", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ lojaId, codigo: c }) });
      const d = await r.json();
      if (r.ok) {
        sessionStorage.setItem(chave, c);
        onChange(d.cupom);
      }
      else setErro(d.error ?? "Não deu pra conferir o cupom.");
    } catch {
      setErro("Não deu pra conferir o cupom. Tente de novo.");
    } finally {
      setBuscando(false);
    }
  }

  if (aplicado) {
    return (
      <p className="flex items-center justify-between gap-3 text-[0.85rem]">
        <span className="min-w-0 break-all">Código {aplicado.codigo} no pedido</span>
        <button type="button" onClick={() => {
            sessionStorage.removeItem(chave);
            onChange(null);
          }} className="min-h-11 flex-none font-extrabold text-acao">
          Tirar
        </button>
      </p>
    );
  }
  if (!aberto) {
    return (
      <button type="button" onClick={() => setAberto(true)} className="mb-1 min-h-11 text-[0.85rem] font-extrabold text-acao">
        Tenho um cupom
      </button>
    );
  }
  return (
    <form onSubmit={aplicar} className="mb-3">
      <div className="flex gap-2">
        <input
          aria-label="Código do cupom"
          placeholder="Código do cupom"
          maxLength={20}
          autoCapitalize="characters"
          value={codigo}
          onChange={(e) => {
            setCodigo(e.target.value);
            setErro("");
          }}
          className={cn(campoTexto, "min-w-0 flex-1 uppercase placeholder:normal-case")}
        />
        <button type="submit" disabled={buscando} className={cn(botaoSecundario, "min-h-11 flex-none")}>
          {buscando ? "..." : "Aplicar"}
        </button>
      </div>
      {erro && (
        <p role="alert" className="mt-1.5 text-[0.82rem] font-bold text-sit-erro">
          {erro}
        </p>
      )}
    </form>
  );
}
