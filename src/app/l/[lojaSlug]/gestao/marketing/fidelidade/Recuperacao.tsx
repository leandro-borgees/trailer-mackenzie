"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/shadcn/button";
import { numeroDigitado } from "@/lib/numero";
import type { RecuperacaoRegra } from "@/lib/recuperacao/dados";
import { createClient } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/supabase/is-configured";

const campo = "mt-1 h-11 w-full rounded-md border border-admin-input bg-card px-3 tabular-nums";

export function Recuperacao({ lojaId, inicial }: { lojaId: string; inicial: { regra: RecuperacaoRegra; enviadas: number } | null }) {
  const r = inicial?.regra;
  const [ativa, setAtiva] = useState(r?.ativa ?? false);
  const [f, setF] = useState({ dias: String(r?.dias ?? 30), cupom: String(r?.cupom_valor ?? 0).replace(".", ","), minimo: String(r?.minimo_produtos ?? 0).replace(".", ","), mensagem: r?.mensagem ?? "" });
  const [aviso, setAviso] = useState("");
  const router = useRouter();
  const [salvando, setSalvando] = useState(false);

  if (!inicial) return <p className="text-sm">Recuperação de clientes indisponível por enquanto.</p>;

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    const dias = numeroDigitado(f.dias), cupom = numeroDigitado(f.cupom || "0"), minimo = numeroDigitado(f.minimo || "0"), mensagem = f.mensagem.trim();
    if (!(Number.isInteger(dias) && dias >= 15 && dias <= 150)) return setAviso("Os dias vão de 15 a 150.");
    if (!(cupom >= 0 && cupom <= 200)) return setAviso("O cupom vai de R$ 0 a R$ 200.");
    if (!(minimo >= 0)) return setAviso("Confira o mínimo em produtos.");
    if (mensagem.length < 5) return setAviso("Escreva a mensagem.");
    setSalvando(true);
    const { error } = isSupabaseConfigured
      ? await createClient().from("recuperacao_regras").upsert({ loja_id: lojaId, ativa, dias, cupom_valor: cupom, minimo_produtos: minimo, mensagem })
      : { error: null };
    setSalvando(false);
    if (!error) router.refresh();
    setAviso(error ? "Não foi possível salvar. Tente de novo." : "Salvo.");
  }

  const numero = (k: "dias" | "cupom" | "minimo", rotulo: string) => (
    <label className="text-sm font-medium">
      {rotulo}
      <input inputMode="decimal" value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} className={campo} />
    </label>
  );

  return (
    <form onSubmit={salvar} className="max-w-xl space-y-4">
      <h2 className="text-base font-bold">Cliente sumido</h2>
      <label className="flex min-h-11 items-center gap-3 text-sm font-semibold">
        <input type="checkbox" className="h-5 w-5 accent-(--mv-acao)" checked={ativa} onChange={(e) => setAtiva(e.target.checked)} />
        Envio automático ligado
      </label>
      <div className="grid gap-3 sm:grid-cols-3">
        {numero("dias", "Sem pedir há (dias)")}
        {numero("cupom", "Cupom (R$)")}
        {numero("minimo", "Mínimo para usar (R$)")}
      </div>
      <label className="block text-sm font-medium">
        Mensagem
        <textarea maxLength={180} rows={3} value={f.mensagem} onChange={(e) => setF({ ...f, mensagem: e.target.value })} className="mt-1 w-full rounded-md border border-admin-input bg-card px-3 py-2" />
      </label>
      <p className="text-sm text-muted-foreground">Vai por notificação, só para quem ativou no cardápio, entre 11h e 20h. O cupom vale 7 dias.</p>
      {aviso && (
        <p role="status" className="text-sm font-semibold">
          {aviso}
        </p>
      )}
      <Button type="submit" className="min-h-11" disabled={salvando}>
        {salvando ? "Salvando..." : "Salvar"}
      </Button>
      <p className="text-sm tabular-nums">
        {inicial.enviadas} {inicial.enviadas === 1 ? "cliente avisado" : "clientes avisados"}
      </p>
    </form>
  );
}
