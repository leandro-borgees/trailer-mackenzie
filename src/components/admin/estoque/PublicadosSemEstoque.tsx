"use client";

import { useCallback, useEffect, useState } from "react";
import { ChannelLogo } from "@/components/admin/mesaviva/origem-badge";
import { Panel, PanelHeader } from "@/components/admin/mesaviva/shared";
import { Button } from "@/components/ui/shadcn/button";
import type { PublicadoSemEstoque } from "@/lib/integracoes/pausas";

interface Resultado { conta: string; estado: "confirmado" | "falhou" | "manual" }
const ROTULO = { confirmado: "confirmado", falhou: "falhou", manual: "ação manual" } as const;

async function chamar(corpo: Record<string, unknown>) {
  const r = await fetch("/api/estoque/marketplace", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(corpo) });
  const j = (await r.json().catch(() => ({}))) as { itens?: PublicadoSemEstoque[]; contas?: Resultado[]; error?: string };
  if (!r.ok) throw new Error(j.error ?? "Não foi possível concluir.");
  return j;
}

/** Só aparece quando há item sem estoque publicado em alguma conta. Nada é pausado sozinho. */
export function PublicadosSemEstoque({ lojaId }: { lojaId: string }) {
  const [itens, setItens] = useState<PublicadoSemEstoque[]>([]);
  const [aviso, setAviso] = useState<Record<string, string>>({});
  const [ocupado, setOcupado] = useState(false);
  const carregar = useCallback(() => chamar({ lojaId, acao: "listar" }).then((j) => setItens(j.itens ?? [])).catch(() => {}), [lojaId]);
  useEffect(() => { void carregar(); }, [carregar]);

  const agir = async (produtoId: string, acao: "pausar" | "reativar") => {
    setOcupado(true);
    try {
      const j = await chamar({ lojaId, produtoId, acao });
      setAviso((a) => ({ ...a, [produtoId]: (j.contas ?? []).map((c) => `${c.conta}: ${ROTULO[c.estado]}`).join(" · ") || "Nada a fazer." }));
      await carregar();
    } catch (e) {
      setAviso((a) => ({ ...a, [produtoId]: (e as Error).message }));
    } finally {
      setOcupado(false);
    }
  };

  if (itens.length === 0) return null;
  return (
    <Panel>
      <PanelHeader title="Sem estoque e publicados" description="Itens que ainda podem estar à venda nas suas contas." />
      <ul className="divide-y divide-admin-border">
        {itens.map((i) => (
          <li key={i.produtoId} className="space-y-1 p-4 text-sm">
            <p className="font-semibold">{i.nome} <span className="font-normal text-admin-muted-foreground">· <b className={i.semEstoque ? "text-sit-erro" : "text-sit-pronto"}>{i.semEstoque ? "sem estoque" : "estoque reposto"}</b></span></p>
            <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-admin-muted-foreground">
              {i.contas.map((c) => (
                <span key={c.id} className="inline-flex items-center gap-1.5">
                  <ChannelLogo origem={c.manual ? "99food" : "ifood"} altura={14} />
                  {c.nome}{c.pausa ? ` (pausado: ${c.pausa === "manual" ? "manual" : "falta de estoque"})` : ""}
                </span>
              ))}
            </p>
            <div className="flex flex-wrap gap-2">
              {i.semEstoque && i.contas.some((c) => !c.pausa && !c.manual) && <Button size="sm" variant="outline" disabled={ocupado} onClick={() => void agir(i.produtoId, "pausar")}>Pausar nas contas</Button>}
              {!i.semEstoque && i.contas.some((c) => c.pausa === "estoque") && <Button size="sm" variant="outline" disabled={ocupado || i.pausadoNoCardapio} onClick={() => void agir(i.produtoId, "reativar")}>Reativar</Button>}
            </div>
            {aviso[i.produtoId] && <p className="text-xs">{aviso[i.produtoId]}</p>}
          </li>
        ))}
      </ul>
    </Panel>
  );
}
