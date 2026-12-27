"use client";

import { useEffect, useState } from "react";
import { Panel, PanelHeader } from "@/components/admin/mesaviva/shared";
import { Button } from "@/components/ui/shadcn/button";
import { createClient } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/supabase/is-configured";

const campo = "mt-1 h-11 w-full rounded-md border border-admin-input bg-card px-3 tabular-nums";

export function AgendamentoPanel({ lojaId }: { lojaId: string }) {
  const [f, setF] = useState<{ ativo: boolean; antecedencia: string; dias: string } | null>(isSupabaseConfigured ? null : { ativo: false, antecedencia: "60", dias: "2" });
  const [aviso, setAviso] = useState("");
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    if (!isSupabaseConfigured) return;
    createClient()
      .from("loja_config")
      .select("agendamento_ativo, agendamento_antecedencia_min, agendamento_dias")
      .eq("loja_id", lojaId)
      .maybeSingle()
      .then(({ data }) => data && setF({ ativo: data.agendamento_ativo, antecedencia: String(data.agendamento_antecedencia_min), dias: String(data.agendamento_dias) }));
  }, [lojaId]);

  if (!f) return null;

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    const antecedencia = Number(f!.antecedencia), dias = Number(f!.dias);
    if (!(Number.isInteger(antecedencia) && antecedencia >= 15 && antecedencia <= 1440)) return setAviso("A antecedência vai de 15 a 1440 minutos.");
    if (!(Number.isInteger(dias) && dias >= 1 && dias <= 7)) return setAviso("Os dias vão de 1 a 7.");
    setSalvando(true);
    const { error } = isSupabaseConfigured
      ? await createClient().from("loja_config").update({ agendamento_ativo: f!.ativo, agendamento_antecedencia_min: antecedencia, agendamento_dias: dias }).eq("loja_id", lojaId)
      : { error: null };
    setSalvando(false);
    setAviso(error ? "Não foi possível salvar. Tente de novo." : "Salvo.");
  }

  return (
    <Panel id="agendamento">
      <PanelHeader title="Pedido agendado" />
      <form onSubmit={salvar} className="grid gap-3 p-4 sm:grid-cols-2">
        <label className="flex min-h-11 items-center gap-3 text-sm font-semibold sm:col-span-2">
          <input type="checkbox" className="h-5 w-5 accent-(--mv-acao)" checked={f.ativo} onChange={(e) => setF({ ...f, ativo: e.target.checked })} />
          Cliente pode agendar
        </label>
        <label className="text-sm font-medium">
          Antecedência mínima (min)
          <input inputMode="numeric" value={f.antecedencia} onChange={(e) => setF({ ...f, antecedencia: e.target.value })} className={campo} />
        </label>
        <label className="text-sm font-medium">
          Até quantos dias à frente
          <input inputMode="numeric" value={f.dias} onChange={(e) => setF({ ...f, dias: e.target.value })} className={campo} />
        </label>
        <p className="text-sm text-muted-foreground sm:col-span-2">Os horários seguem o funcionamento salvo. Para receber agendamento com a loja fechada, ligue a abertura automática: fechando pela chave, o agendamento também para.</p>
        {aviso && (
          <p role="status" className="text-sm font-semibold sm:col-span-2">
            {aviso}
          </p>
        )}
        <Button type="submit" className="min-h-11 justify-self-start" disabled={salvando}>
          {salvando ? "Salvando..." : "Salvar"}
        </Button>
      </form>
    </Panel>
  );
}
