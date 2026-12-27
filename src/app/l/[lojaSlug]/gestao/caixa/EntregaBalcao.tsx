"use client";

import { useState } from "react";
import { Button } from "@/components/ui/shadcn/button";
import { formatMoney } from "@/lib/format";
import { isSupabaseConfigured } from "@/lib/supabase/is-configured";

export type CamposEntrega = { telefone: string; cep: string; numero: string; logradouro: string; bairro: string; complemento: string; referencia: string };
export const ENTREGA_VAZIA: CamposEntrega = { telefone: "", cep: "", numero: "", logradouro: "", bairro: "", complemento: "", referencia: "" };
export type Cotacao = { chave: string; taxa: number; km: number; minimo: number; aproximado: boolean; endereco: Record<string, unknown> };

/** A cotação vale só para o endereço consultado: mudou o campo, calcula de novo. */
export const chaveDaEntrega = (e: CamposEntrega) => [e.cep.replace(/\D/g, ""), e.numero, e.logradouro, e.bairro].map((t) => t.trim()).join("|");

export function EntregaBalcao({ lojaSlug, campos, mudar, cotacao, aoCotar, itens, classe }: {
  lojaSlug: string;
  campos: CamposEntrega;
  mudar: (e: CamposEntrega) => void;
  cotacao: Cotacao | null;
  aoCotar: (c: Cotacao | null) => void;
  /** total dos itens, para avisar do pedido mínimo (no telefone quem decide é a loja) */
  itens: number;
  classe: string;
}) {
  const [calculando, setCalculando] = useState(false);
  const [erro, setErro] = useState("");

  const campo = (chave: keyof CamposEntrega, rotulo: string, extra: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <label className="block text-sm font-medium">
      {rotulo}
      <input {...extra} value={campos[chave]} onChange={(e) => mudar({ ...campos, [chave]: e.target.value })} className={classe} />
    </label>
  );

  async function calcular() {
    setErro("");
    setCalculando(true);
    const chave = chaveDaEntrega(campos);
    try {
      if (!isSupabaseConfigured) {
        const endereco = { cep: campos.cep, logradouro: campos.logradouro || "Rua fictícia", numero: campos.numero, bairro: campos.bairro, cidade: "Cidade", uf: "SP" };
        return aoCotar({ chave, taxa: 8, km: 2, minimo: 0, aproximado: false, endereco });
      }
      const r = await fetch("/api/entrega/cotar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ lojaSlug, cep: campos.cep, numero: campos.numero, logradouro: campos.logradouro, bairro: campos.bairro }),
      });
      const j = await r.json();
      if (!r.ok || !j.ok) {
        aoCotar(null);
        return setErro(j.mensagem ?? j.error ?? "Não foi possível calcular a entrega.");
      }
      aoCotar({ chave, taxa: j.taxa, km: j.distancia_km, minimo: Number(j.pedido_minimo ?? 0), aproximado: !!j.aproximado, endereco: { ...j.endereco, numero: campos.numero.trim() } });
    } catch {
      setErro("Não foi possível calcular a entrega agora. Tente de novo.");
    } finally {
      setCalculando(false);
    }
  }

  const vale = cotacao && cotacao.chave === chaveDaEntrega(campos) ? cotacao : null;
  return (
    <div className="space-y-2 rounded-md border border-admin-border p-3">
      {campo("telefone", "Telefone", { inputMode: "tel", maxLength: 30 })}
      <div className="grid grid-cols-2 gap-2">
        {campo("cep", "CEP", { inputMode: "numeric", maxLength: 9 })}
        {campo("numero", "Número", { maxLength: 12 })}
      </div>
      {campo("logradouro", "Rua (se o CEP não trouxer)", { maxLength: 120 })}
      <div className="grid grid-cols-2 gap-2">
        {campo("bairro", "Bairro", { maxLength: 80 })}
        {campo("complemento", "Complemento", { maxLength: 80 })}
      </div>
      {campo("referencia", "Referência", { maxLength: 120 })}
      <Button variant="outline" className="min-h-11 w-full" disabled={calculando || campos.cep.replace(/\D/g, "").length !== 8 || !campos.numero.trim()} onClick={calcular}>
        {calculando ? "Calculando..." : "Calcular taxa"}
      </Button>
      {erro && <p role="alert" className="text-sm font-semibold">{erro}</p>}
      {vale && (
        <p className="text-sm font-bold">
          Taxa {formatMoney(vale.taxa)} · {vale.km.toFixed(1).replace(".", ",")} km
          {vale.aproximado && <span className="block font-medium">Distância aproximada pelo CEP. Confira a rua.</span>}
          {itens < vale.minimo && <span className="block font-medium">Abaixo do pedido mínimo de entrega ({formatMoney(vale.minimo)}).</span>}
        </p>
      )}
    </div>
  );
}
