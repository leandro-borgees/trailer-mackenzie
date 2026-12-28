"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/shadcn/button";
import { formatMoney } from "@/lib/format";
import { numeroDigitado } from "@/lib/numero";
import type { DadosFidelidade, Regra } from "@/lib/fidelidade/dados";
import { isSupabaseConfigured } from "@/lib/supabase/is-configured";
import { createClient } from "@/lib/supabase/client";

const CAMPOS = [
  { chave: "pedidos", rotulo: "Quantos pedidos", min: 2, max: 50, inteiro: true },
  { chave: "dias", rotulo: "Em quantos dias", min: 1, max: 365, inteiro: true },
  { chave: "valor", rotulo: "Valor do cupom (R$)", min: 1, max: 500, inteiro: false },
  { chave: "validade_dias", rotulo: "Cupom vale por (dias)", min: 1, max: 365, inteiro: true },
  { chave: "minimo_produtos", rotulo: "Mínimo em produtos para usar (R$)", min: 0, max: 10000, inteiro: false },
] as const;

export function Fidelidade({ lojaId, dados }: { lojaId: string; dados: DadosFidelidade | null }) {
  const [ativa, setAtiva] = useState(dados?.regra.ativa ?? false);
  const [campos, setCampos] = useState<Record<string, string>>(() => Object.fromEntries(CAMPOS.map((c) => [c.chave, String(dados?.regra[c.chave] ?? "").replace(".", ",")])));
  const [aviso, setAviso] = useState("");
  const router = useRouter();
  const [salvando, setSalvando] = useState(false);
  const [salvaLigada, setSalvaLigada] = useState(dados?.regra.ativa ?? false);

  if (!dados) return <p className="text-sm">Fidelidade indisponível por enquanto.</p>;

  async function salvar() {
    const regra = { ativa } as Regra;
    for (const c of CAMPOS) {
      const n = numeroDigitado(campos[c.chave]);
      if (n < c.min || n > c.max || (c.inteiro && !Number.isInteger(n))) return setAviso(`Confira o campo "${c.rotulo}".`);
      regra[c.chave] = n;
    }
    setSalvando(true);
    let erro = null;
    if (isSupabaseConfigured) {
      // ligar de novo recomeça a contagem: pedidos de antes não contam
      const ligou = ativa && !salvaLigada;
      erro = (await createClient().from("fidelidade_regras").upsert({ loja_id: lojaId, ...regra, ...(ligou && { ativa_desde: new Date().toISOString() }) })).error;
    }
    setSalvando(false);
    if (!erro) setSalvaLigada(ativa);
    if (!erro) router.refresh();
    setAviso(erro ? "Não foi possível salvar. Tente de novo." : "Regra salva.");
  }

  const v = (k: string) => campos[k] || "?";
  return (
    <div className="max-w-xl space-y-4">
      <label className="flex min-h-11 items-center gap-3 text-sm font-semibold">
        <input type="checkbox" className="h-5 w-5 accent-(--mv-acao)" checked={ativa} onChange={(e) => setAtiva(e.target.checked)} />
        Programa de fidelidade ligado
      </label>
      <div className="grid gap-3 sm:grid-cols-2">
        {CAMPOS.map((c) => (
          <label key={c.chave} className="text-sm font-medium">
            {c.rotulo}
            <input inputMode="decimal" value={campos[c.chave]} onChange={(e) => setCampos({ ...campos, [c.chave]: e.target.value })} className="mt-1 h-11 w-full rounded-md border border-admin-input bg-card px-3 tabular-nums" />
          </label>
        ))}
      </div>
      <p className="text-sm text-muted-foreground">
        A cada {v("pedidos")} pedidos pagos pelo TeiFood e concluídos em {v("dias")} dias, o cliente ganha um cupom. O desconto vale só nos produtos, não na entrega, e não soma com promoção. Pedidos do iFood e da 99Food não contam. A contagem começa quando você liga.
      </p>
      {aviso && <p role="status" className="text-sm font-semibold">{aviso}</p>}
      <Button className="min-h-11" disabled={salvando} onClick={salvar}>{salvando ? "Salvando..." : "Salvar"}</Button>
      <p className="text-sm tabular-nums">
        {dados.emitidos} {dados.emitidos === 1 ? "cupom entregue" : "cupons entregues"} · {dados.usados} {dados.usados === 1 ? "usado" : "usados"}
        {dados.usados > 0 && ` · ${formatMoney(dados.desconto)} em desconto`}
      </p>
    </div>
  );
}
