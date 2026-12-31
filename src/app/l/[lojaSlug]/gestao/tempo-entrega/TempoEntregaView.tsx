"use client";

// Tela enxuta só do acréscimo de tempo de entrega — pra loja com muito pedido avisar que
// vai demorar mais, sem abrir a tela cheia de Ajustes > Entrega (que tem faixas, zonas,
// raio…). Pensada pro papel "operador" (gestor de pedidos simplificado), mas qualquer
// papel chega aqui.
import { useState } from "react";
import { Clock } from "lucide-react";
import { AppShell } from "@/components/admin/teifood/app-shell";
import { PageHeader, Panel, PanelHeader } from "@/components/admin/teifood/shared";
import { Button } from "@/components/ui/shadcn/button";
import { Input } from "@/components/ui/shadcn/input";
import { useToast } from "@/components/ui/toast/toast-context";

export function TempoEntregaView({
  lojaId,
  lojaSlug,
  nomeLoja,
  acrescimoInicial,
}: {
  lojaId: string;
  lojaSlug: string;
  nomeLoja: string;
  acrescimoInicial: number;
}) {
  const { mostrarToast } = useToast();
  const [minutos, setMinutos] = useState(String(acrescimoInicial));
  const [salvando, setSalvando] = useState(false);

  async function salvar() {
    setSalvando(true);
    try {
      const r = await fetch("/api/entrega/acrescimo", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ lojaId, minutos: Number(minutos) || 0 }),
      });
      const corpo = (await r.json().catch(() => ({}))) as { error?: string };
      if (!r.ok) throw new Error(corpo.error ?? "Não deu pra salvar.");
      mostrarToast("Acréscimo de tempo salvo.");
    } catch (e) {
      mostrarToast(e instanceof Error ? e.message : "Não deu pra salvar.", "erro");
    } finally {
      setSalvando(false);
    }
  }

  return (
    <AppShell lojaSlug={lojaSlug} nomeLoja={nomeLoja}>
      <PageHeader title="Acréscimo de tempo" description="Soma esses minutos na previsão de entrega mostrada ao cliente, em cima do tempo de preparo normal." />
      <Panel>
        <PanelHeader title="Tempo extra" icone={<Clock />} />
        <div className="flex flex-wrap items-end gap-3 p-4">
          <div className="space-y-1.5">
            <label htmlFor="acrescimo-min" className="block text-sm font-semibold text-admin-foreground">
              Minutos a mais
            </label>
            <Input
              id="acrescimo-min"
              inputMode="numeric"
              value={minutos}
              onChange={(e) => setMinutos(e.target.value.replace(/\D/g, ""))}
              className="h-11 w-28"
            />
          </div>
          <Button className="h-11" disabled={salvando} onClick={salvar}>
            {salvando ? "Salvando…" : "Salvar"}
          </Button>
        </div>
      </Panel>
    </AppShell>
  );
}
