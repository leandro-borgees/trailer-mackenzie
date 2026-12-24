"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/shadcn/button";
import { useToast } from "@/components/ui/toast/toast-context";
import { avancarStatusSupabase } from "@/lib/data/pedidos-actions";
import { isSupabaseConfigured } from "@/lib/supabase/is-configured";
import type { OrigemPedido } from "@/lib/types";

/** Mesmo caminho da fila de Pedidos: iFood e 99Food são avisados antes de gravar. */
export function BotaoPronto({ pedidoId, origem, rotulo }: { pedidoId: string; origem?: OrigemPedido; rotulo: string }) {
  const router = useRouter();
  const { mostrarToast } = useToast();
  const [ocupado, setOcupado] = useState(false);

  async function marcar() {
    if (!isSupabaseConfigured) return mostrarToast("Modo demonstração: nada é salvo.");
    setOcupado(true);
    try {
      await avancarStatusSupabase(pedidoId, "finalizado", origem);
      mostrarToast("Pedido pronto");
      router.refresh();
    } catch (e) {
      mostrarToast(e instanceof Error && e.message ? e.message : "Não deu pra marcar como pronto. Tente de novo.", "erro");
      setOcupado(false);
    }
  }

  return (
    <Button variant="pronto" className="min-h-12 w-full sm:w-auto" disabled={ocupado} onClick={marcar} aria-label={`Marcar pronto: ${rotulo}`}>
      {ocupado ? "Salvando..." : "Pronto"}
    </Button>
  );
}
