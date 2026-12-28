"use client";

import { useState } from "react";
import { Panel } from "@/components/admin/mesaviva/shared";
import { Switch } from "@/components/ui/shadcn/switch";
import { useDisponibilidade } from "../useDisponibilidade";
import type { Produto } from "@/lib/types";

/** Todos os produtos publicados, com a chave "disponível hoje" ao lado do nome. */
export function ListaDisponibilidade({ iniciais, semEstoque }: { iniciais: Produto[]; semEstoque: string[] }) {
  const [produtos, setProdutos] = useState(iniciais);
  const alternar = useDisponibilidade(produtos, setProdutos);
  const faltando = new Set(semEstoque);
  if (!produtos.length) return null;

  return (
    <Panel className="p-4 sm:p-5">
      <h2 className="text-lg font-bold text-titulo">Produtos à venda hoje</h2>
      <ul className="mt-3 grid gap-x-8 md:grid-cols-2">
        {produtos.map((p) => (
          <li key={p.id} className="flex min-h-14 items-center gap-3 border-t border-admin-border py-2">
            <Switch aria-label={`${p.nome}: disponível hoje`} checked={p.disponivel_hoje} onCheckedChange={() => alternar(p.id)} />
            <span className="min-w-0 flex-1">
              <span className="line-clamp-2 text-sm font-bold break-words">{p.nome}</span>
              <span className="block truncate text-xs text-admin-muted-foreground">
                {[p.categoria, !p.disponivel_hoje && "pausado à mão", faltando.has(p.id) && "sem estoque"].filter(Boolean).join(" · ")}
              </span>
            </span>
          </li>
        ))}
      </ul>
    </Panel>
  );
}
