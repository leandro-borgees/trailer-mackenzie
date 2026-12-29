"use client";

import type { Disputa } from "@/lib/types";
import { resolverItensDaDisputa } from "./disputas-resolver";

const COLUNAS = "id, pedido_id, pedido_origem_id, acao, mensagem, expira_em, acao_timeout, status, itens";

export async function buscarDisputasPendentesSupabase(lojaId: string): Promise<Disputa[]> {
  const { createClient } = await import("@/lib/supabase/client");
  const supabase = createClient();
  const { data, error } = await supabase
    .from("ifood_disputas")
    .select(COLUNAS)
    .eq("loja_id", lojaId)
    .eq("status", "pendente")
    .order("expira_em", { ascending: true });
  if (error) throw error;
  return resolverItensDaDisputa(supabase, (data ?? []) as Disputa[]);
}

/** Responde a negociação: o servidor avisa o iFood e só então fecha a disputa aqui. */
export async function responderDisputaIfood(disputaId: string, acao: "aceitar" | "recusar", motivo?: string): Promise<void> {
  const resposta = await fetch("/api/integracoes/ifood/disputa", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ disputaId, acao, motivo }),
  });
  if (!resposta.ok) {
    const dados = await resposta.json().catch(() => ({}));
    throw new Error(dados.error ?? "Não foi possível responder ao iFood.");
  }
}
