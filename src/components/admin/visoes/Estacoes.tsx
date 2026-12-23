"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/supabase/is-configured";
import { useToast } from "@/components/ui/toast/toast-context";
import type { ProdutoEstacao } from "@/lib/data/operacao";

/** Diz em qual estação cada produto é preparado. Salva ao sair do campo. */
export function Estacoes({ produtos, sugestoes }: { produtos: ProdutoEstacao[]; sugestoes: string[] }) {
  const router = useRouter();
  const { mostrarToast } = useToast();
  const [erro, setErro] = useState<string | null>(null);

  async function salvar(p: ProdutoEstacao, valor: string) {
    const estacao = valor.trim().slice(0, 30) || null;
    if (estacao === p.estacao) return;
    if (!isSupabaseConfigured) return setErro("Modo demonstração: nada é salvo.");
    const { error } = await createClient().from("produtos").update({ estacao }).eq("id", p.id).select("id").single();
    if (error) return setErro(`Não deu pra salvar a estação de ${p.nome}. Tente de novo.`);
    setErro(null);
    mostrarToast("Estação salva");
    router.refresh();
  }

  return (
    <details className="rounded-xl border border-admin-border bg-admin-card p-5">
      <summary className="cursor-pointer text-lg font-bold">Estações da cozinha</summary>
      <p className="mt-2 text-sm text-admin-muted-foreground">Escreva onde cada produto é preparado (Chapa, Fritadeira, Bebidas...). Aí dá para ver a fila de uma estação só.</p>
      <datalist id="estacoes">
        {sugestoes.map((s) => (
          <option key={s} value={s} />
        ))}
      </datalist>
      {erro && <p role="alert" className="mt-2 text-sm font-medium text-admin-destructive">{erro}</p>}
      <ul className="mt-3 grid gap-x-6 gap-y-2 md:grid-cols-2">
        {produtos.map((p) => (
          <li key={p.id} className="grid grid-cols-[minmax(0,1fr)_10rem] items-center gap-3">
            <span className="min-w-0 break-words text-sm">{p.nome}</span>
            <input aria-label={`Estação de ${p.nome}`} list="estacoes" maxLength={30} defaultValue={p.estacao ?? ""} onBlur={(e) => salvar(p, e.target.value)} className="h-11 min-w-0 rounded-md border border-admin-input bg-admin-card px-3 text-sm" />
          </li>
        ))}
      </ul>
    </details>
  );
}
