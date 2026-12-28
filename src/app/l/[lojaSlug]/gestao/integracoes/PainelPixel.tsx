"use client";

import { useState } from "react";
import { Panel, PanelHeader } from "@/components/admin/mesaviva/shared";
import { Button } from "@/components/ui/shadcn/button";
import { pixelValido } from "@/lib/pixel";
import { createClient } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/supabase/is-configured";

export function PainelPixel({ lojaId, inicial }: { lojaId: string; inicial: string | null }) {
  const [id, setId] = useState(inicial ?? "");
  const [aviso, setAviso] = useState("");
  const [salvando, setSalvando] = useState(false);

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    const valor = id.trim();
    if (valor && !pixelValido(valor)) return setAviso("O ID do Pixel tem só números (10 a 20).");
    setSalvando(true);
    const { error } = isSupabaseConfigured
      ? await createClient().from("loja_config").update({ meta_pixel_id: valor || null }).eq("loja_id", lojaId)
      : { error: null };
    setSalvando(false);
    setAviso(error ? "Não foi possível salvar. Tente de novo." : valor ? "Pixel ligado no seu cardápio." : "Pixel desligado.");
  }

  return (
    <Panel>
      <PanelHeader title="Pixel da Meta" />
      <form onSubmit={salvar} className="flex flex-wrap items-end gap-3 p-4">
        <label className="min-w-0 flex-1 text-sm font-medium lg:max-w-[560px]">
          ID do Pixel
          <input value={id} onChange={(e) => setId(e.target.value)} inputMode="numeric" maxLength={20} className="mt-1 h-11 w-full rounded-md border border-admin-input bg-card px-3 tabular-nums" />
        </label>
        <Button type="submit" className="min-h-11" disabled={salvando}>
          {salvando ? "Salvando..." : "Salvar"}
        </Button>
        {aviso && (
          <p role="status" className="w-full text-sm font-semibold">
            {aviso}
          </p>
        )}
      </form>
    </Panel>
  );
}
