"use client";

import { useState } from "react";
import { botaoSecundario, campoTexto } from "./botoes";
import { modoDemo } from "@/lib/mock/demo/modo";
import { formatMoney } from "@/lib/format";
import { cn } from "@/lib/cn";

type Resultado = { erro: string } | { taxa: number; km: number; minimo: number };

/** Estimativa da taxa só pelo CEP, no topo do cardápio. O valor cobrado é o do checkout, com o número. */
export function TaxaPorCep({ lojaSlug, acrescimoMin, preparoMin }: { lojaSlug: string; acrescimoMin: number; preparoMin: number }) {
  // fechado no começo: o cardápio aparece já na primeira tela do celular
  const [aberto, setAberto] = useState(false);
  const [cep, setCep] = useState("");
  const [numero, setNumero] = useState("");
  const [buscando, setBuscando] = useState(false);
  const [r, setR] = useState<Resultado | null>(null);

  async function calcular(e: React.FormEvent) {
    e.preventDefault();
    const limpo = cep.replace(/\D/g, "");
    if (limpo.length !== 8) return setR({ erro: "Digite os 8 números do CEP." });
    setBuscando(true);
    setR(null);
    try {
      if (modoDemo) return setR({ taxa: 5, km: 1.8, minimo: 20 });
      const resposta = await fetch("/api/entrega/cotar", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ lojaSlug, cep: limpo, numero: numero.trim() || undefined }) });
      const j = await resposta.json();
      setR(
        resposta.ok && j.ok
          ? { taxa: Number(j.taxa), km: Number(j.distancia_km), minimo: Number(j.pedido_minimo ?? 0) }
          : j.motivo === "fora_da_area"
            ? { erro: "Pelo CEP, parece fora da área de entrega. Confira no carrinho com o número da casa." }
            : { erro: j.mensagem ?? j.error ?? "Não foi possível calcular agora." },
      );
    } catch {
      setR({ erro: "Não foi possível calcular agora." });
    } finally {
      setBuscando(false);
    }
  }

  if (!aberto) {
    return (
      <button type="button" onClick={() => setAberto(true)} className="flex min-h-11 items-center text-[0.85rem] font-extrabold text-acao">
        {/* rótulo curto no celular, para ficar na mesma linha de "Informações da loja" */}
        <span className="md:hidden">Taxa pelo CEP</span>
        <span className="max-md:hidden">Calcular a entrega pelo CEP</span>
      </button>
    );
  }

  return (
    <form onSubmit={calcular} className="w-full max-w-sm">
      <label htmlFor="cep-topo" className="mb-1.5 block text-[0.85rem] font-bold">
        Calcular a entrega pelo CEP
      </label>
      <div className="flex gap-2">
        <input
          autoFocus
          id="cep-topo"
          inputMode="numeric"
          autoComplete="postal-code"
          placeholder="00000-000"
          value={cep}
          onChange={(e) => {
            const d = e.target.value.replace(/\D/g, "").slice(0, 8);
            setCep(d.length > 5 ? `${d.slice(0, 5)}-${d.slice(5)}` : d);
            setR(null);
          }}
          className={cn(campoTexto, "min-w-0 flex-1")}
        />
        <input
          aria-label="Número da casa"
          placeholder="Nº"
          inputMode="numeric"
          maxLength={12}
          value={numero}
          onChange={(e) => {
            setNumero(e.target.value);
            setR(null);
          }}
          className={cn(campoTexto, "w-20 flex-none")}
        />
        <button type="submit" disabled={buscando} className={cn(botaoSecundario, "min-h-11 flex-none")}>
          {buscando ? "..." : "Calcular"}
        </button>
      </div>
      <p role="status" className={cn("mt-1.5 text-[0.85rem] tabular-nums", r && "erro" in r ? "font-bold text-sit-erro" : "text-ink-soft")}>
        {!r
          ? ""
          : "erro" in r
            ? r.erro
            : `${numero.trim() ? "Estimativa" : "Sem o número da casa o valor pode mudar. Estimativa"}: ${r.taxa > 0 ? formatMoney(r.taxa) : "grátis"} · ${r.km.toFixed(1).replace(".", ",")} km · cerca de ${preparoMin + acrescimoMin} min${r.minimo > 0 ? ` · mínimo ${formatMoney(r.minimo)}` : ""}`}
      </p>
    </form>
  );
}
