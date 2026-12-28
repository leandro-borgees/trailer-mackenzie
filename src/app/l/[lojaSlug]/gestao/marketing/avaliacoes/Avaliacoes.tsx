"use client";

import { useState } from "react";
import { EmptyState, Panel } from "@/components/admin/mesaviva/shared";
import { Button } from "@/components/ui/shadcn/button";
import { estrelas, type AvaliacaoAdmin } from "@/lib/avaliacoes/tipos";
import { isSupabaseConfigured } from "@/lib/supabase/is-configured";
import { createClient } from "@/lib/supabase/client";

export function Avaliacoes({ iniciais }: { iniciais: AvaliacaoAdmin[] | null }) {
  const [lista, setLista] = useState(iniciais ?? []);
  const [erro, setErro] = useState("");

  if (!iniciais) return <p className="text-sm">Avaliações indisponíveis por enquanto.</p>;
  if (!lista.length)
    return (
      <Panel>
        <EmptyState illustration="clipboard" title="Nenhuma avaliação ainda" description="O cliente avalia na tela do pedido, depois de retirar ou receber." />
      </Panel>
    );

  const media = lista.reduce((s, a) => s + a.nota, 0) / lista.length;

  async function alternar(a: AvaliacaoAdmin) {
    setErro("");
    const oculto = !a.comentario_oculto;
    const falha = isSupabaseConfigured ? (await createClient().rpc("avaliacao_ocultar", { p_id: a.id, p_oculto: oculto })).error : null;
    if (falha) return setErro("Não foi possível salvar. Tente de novo.");
    setLista((l) => l.map((x) => (x.id === a.id ? { ...x, comentario_oculto: oculto } : x)));
  }

  return (
    <div className="space-y-3">
      <p className="text-sm font-semibold tabular-nums">
        Média {media.toLocaleString("pt-BR", { maximumFractionDigits: 1 })} de 5 em {lista.length} {lista.length === 1 ? "avaliação" : "avaliações"}
      </p>
      {erro && <p role="alert" className="text-sm">{erro}</p>}
      <ul className="divide-y divide-admin-border rounded-lg border border-admin-border bg-card">
        {lista.map((a) => (
          <li key={a.id} className="flex flex-wrap items-center gap-3 p-4">
            <div className="min-w-0 flex-1 text-sm">
              <p className="font-semibold">
                <span aria-label={`${a.nota} de 5`}>{estrelas(a.nota)}</span> · {new Date(a.criado_em).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })} · pedido #{a.pedido_id.slice(0, 4)}
              </p>
              {a.comentario && <p className="break-words">{a.comentario}{a.comentario_oculto && " (texto escondido do cardápio)"}</p>}
            </div>
            {a.comentario && (
              <Button variant="outline" className="min-h-11" onClick={() => alternar(a)}>
                {a.comentario_oculto ? "Mostrar texto" : "Esconder texto"}
              </Button>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
