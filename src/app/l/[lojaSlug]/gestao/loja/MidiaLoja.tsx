"use client";

import { useState } from "react";
import { Panel, PanelHeader } from "@/components/admin/mesaviva/shared";
import { Button } from "@/components/ui/shadcn/button";
import { uploadImagemProdutoSupabase } from "@/lib/data/produtos-admin";
import { isSupabaseConfigured } from "@/lib/supabase/is-configured";
import { createClient } from "@/lib/supabase/client";
import { modoDemo } from "@/lib/mock/demo/modo";
import type { MidiaLoja as Midia } from "@/lib/loja/midia";

const CAMPOS = [
  { chave: "logo", coluna: "logo_url", rotulo: "Logo", dica: "Quadrada, de preferência 512 x 512", quadro: "h-24 w-24" },
  { chave: "capa", coluna: "capa_url", rotulo: "Capa", dica: "Horizontal, de preferência 1600 x 500", quadro: "h-24 w-full max-w-sm" },
] as const;
const TIPOS = ["image/jpeg", "image/png", "image/webp"];

export function MidiaLoja({ lojaId, inicial, aoMudar }: { lojaId: string; inicial: Midia | null; aoMudar?: (m: Midia) => void }) {
  const [midia, setMidia] = useState(inicial);
  const [enviando, setEnviando] = useState<string | null>(null);
  const [aviso, setAviso] = useState("");

  async function gravar(campo: (typeof CAMPOS)[number], arquivo: File | null) {
    if (arquivo && (!TIPOS.includes(arquivo.type) || arquivo.size > 5 * 1024 * 1024)) return setAviso("Use uma foto JPG, PNG ou WEBP de até 5 MB.");
    setEnviando(campo.chave);
    setAviso("");
    try {
      let url: string | null = arquivo ? URL.createObjectURL(arquivo) : null;
      if (isSupabaseConfigured && !modoDemo) {
        url = arquivo ? await uploadImagemProdutoSupabase(lojaId, arquivo) : null;
        const { data, error } = await createClient().from("loja_config").update({ [campo.coluna]: url }).eq("loja_id", lojaId).select("loja_id");
        if (error || !data.length) throw error ?? new Error("loja sem configuração");
      }
      const nova: Midia = { logo: midia?.logo ?? null, capa: midia?.capa ?? null, [campo.chave]: url };
      setMidia(nova);
      aoMudar?.(nova);
      setAviso(arquivo ? `${campo.rotulo} salva.` : `${campo.rotulo} removida.`);
    } catch (e) {
      console.error(e);
      setAviso("Não deu pra salvar agora. Tente de novo.");
    } finally {
      setEnviando(null);
    }
  }

  return (
    <Panel>
      <PanelHeader title="Capa e logo" />
      <div className="space-y-5 p-4">
        {!midia ? (
          <p className="text-sm text-admin-muted-foreground">Capa e logo indisponíveis por enquanto.</p>
        ) : (
          CAMPOS.map((c) => (
            <div key={c.chave} className="space-y-2">
              <p className="text-sm font-semibold">{c.rotulo}</p>
              {midia[c.chave] && (
                // eslint-disable-next-line @next/next/no-img-element -- prévia no painel
                <img src={midia[c.chave]!} alt={`${c.rotulo} atual`} className={`${c.quadro} rounded-md border border-admin-border object-cover`} />
              )}
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="file"
                  accept={TIPOS.join(",")}
                  aria-label={`Enviar ${c.rotulo.toLowerCase()}`}
                  disabled={!!enviando}
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void gravar(c, f);
                    e.target.value = "";
                  }}
                  className="min-h-11 max-w-full text-sm text-admin-muted-foreground file:mr-3 file:h-11 file:cursor-pointer file:rounded-lg file:border file:border-solid file:border-admin-input file:bg-admin-card file:px-4 file:font-(family-name:--font-marca) file:font-semibold file:text-admin-foreground hover:file:bg-admin-muted"
                />
                {midia[c.chave] && (
                  <Button variant="outline" className="min-h-11" disabled={!!enviando} onClick={() => gravar(c, null)}>
                    Remover
                  </Button>
                )}
              </div>
              <p className="text-xs text-admin-muted-foreground">{enviando === c.chave ? "Enviando..." : c.dica}</p>
            </div>
          ))
        )}
        {aviso && (
          <p role="status" className="text-sm font-semibold">
            {aviso}
          </p>
        )}
      </div>
    </Panel>
  );
}
