"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/supabase/is-configured";

/** Motivo anotado pela loja. Sem a tabela (migration pendente) ou sem anotação, não mostra nada. */
export function MotivoCancelamento({ pedidoId }: { pedidoId: string }) {
  const [achado, setAchado] = useState<{ id: string; motivo: string } | null>(null);
  useEffect(() => {
    if (!isSupabaseConfigured) return;
    createClient()
      .from("pedido_cancelamentos")
      .select("motivo")
      .eq("pedido_id", pedidoId)
      .maybeSingle()
      .then(({ data }) => setAchado(data ? { id: pedidoId, motivo: data.motivo } : null));
  }, [pedidoId]);
  return achado?.id === pedidoId ? <p className="text-sm font-semibold">Motivo do cancelamento: {achado.motivo}</p> : null;
}
