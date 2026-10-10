"use client";

import { useEffect, useState } from "react";
import { avancarEntregaSupabase, avancarStatusSupabase, buscarPedidosAdminSupabase } from "@/lib/data/pedidos-actions";
import { buscarDisputasPendentesSupabase, responderDisputaIfood } from "@/lib/data/disputas-client";
import { createClient } from "@/lib/supabase/client";
import { useToast } from "@/components/ui/toast/toast-context";
import { AdminPedidosView } from "./AdminPedidosView";
import type { Disputa, PedidoAdmin, StatusPedido } from "@/lib/types";

const mensagensStatus: Partial<Record<StatusPedido, string>> = {
  em_preparo: "Pedido em preparo",
  finalizado: "Pedido finalizado",
  cancelado: "Pedido cancelado",
};

export function AdminPedidosSupabase({
  lojaId,
  nomeLoja,
  pedidosIniciais,
  disputasIniciais = [],
}: {
  lojaId: string;
  nomeLoja: string;
  pedidosIniciais: PedidoAdmin[];
  disputasIniciais?: Disputa[];
}) {
  const [pedidos, setPedidos] = useState(pedidosIniciais);
  const [disputas, setDisputas] = useState(disputasIniciais);
  const { mostrarToast } = useToast();

  useEffect(() => {
    let ativo = true;
    const supabase = createClient();
    let canal: ReturnType<typeof supabase.channel> | undefined;

    // espera a sessão resolver antes de assinar — senão o "join" do canal sai
    // sem token de acesso e o RLS trata a conexão como anônima, sem erro
    // nenhum (só não recebe evento algum). Ver src/lib/supabase/client.ts.
    supabase.auth.getSession().then(() => {
      if (!ativo) return;
      canal = supabase
        // nome único por montagem — evita reaproveitar um canal que o Strict
        // Mode (dev) ainda está desinscrevendo de forma assíncrona.
        .channel(`pedidos-lista-admin-${crypto.randomUUID()}`)
        .on("postgres_changes", { event: "*", schema: "public", table: "pedidos", filter: `loja_id=eq.${lojaId}` }, async () => {
          if (!ativo) return;
          try {
            const atualizados = await buscarPedidosAdminSupabase(lojaId);
            if (ativo) setPedidos(atualizados);
          } catch (e) {
            console.error(e);
          }
        })
        // pedido de cancelamento do cliente (iFood): entra/sai da lista na hora
        .on("postgres_changes", { event: "*", schema: "public", table: "ifood_disputas", filter: `loja_id=eq.${lojaId}` }, async () => {
          if (!ativo) return;
          try {
            const pendentes = await buscarDisputasPendentesSupabase(lojaId);
            if (ativo) setDisputas(pendentes);
          } catch (e) {
            console.error(e);
          }
        })
        .subscribe();
    });

    return () => {
      ativo = false;
      if (canal) supabase.removeChannel(canal);
    };
  }, [lojaId]);

  async function onAvancar(pedidoId: string, novoStatus: StatusPedido, motivoCancelamento?: string) {
    const anterior = pedidos;
    setPedidos((atual) =>
      atual.map((p) => (p.id === pedidoId ? { ...p, status: novoStatus } : p)),
    );
    try {
      await avancarStatusSupabase(pedidoId, novoStatus, anterior.find((p) => p.id === pedidoId)?.origem, motivoCancelamento);
      mostrarToast(mensagensStatus[novoStatus] ?? "Pedido atualizado");
    } catch (e) {
      setPedidos(anterior);
      console.error(e);
      mostrarToast("Não deu pra atualizar o status desse pedido. Tente de novo.", "erro");
    }
  }

  async function onEntrega(pedidoId: string, novo: "a_caminho" | "entregue") {
    const anterior = pedidos;
    setPedidos((atual) =>
      atual.map((p) =>
        p.id === pedidoId ? { ...p, status: novo === "entregue" ? "retirado" : "finalizado", entrega_status: novo } : p,
      ),
    );
    try {
      await avancarEntregaSupabase(pedidoId, novo, anterior.find((p) => p.id === pedidoId)?.origem);
      mostrarToast(novo === "a_caminho" ? "Pedido saiu para entrega" : "Pedido entregue");
    } catch (e) {
      setPedidos(anterior);
      console.error(e);
      mostrarToast(e instanceof Error && e.message ? e.message : "Não deu pra atualizar a entrega desse pedido. Tente de novo.", "erro");
    }
  }

  async function onResponderDisputa(disputaId: string, acao: "aceitar" | "recusar", motivo?: string) {
    try {
      await responderDisputaIfood(disputaId, acao, motivo);
      setDisputas((atual) => atual.filter((d) => d.id !== disputaId));
      mostrarToast(acao === "aceitar" ? "Cancelamento aceito" : "Cancelamento recusado");
    } catch (e) {
      console.error(e);
      mostrarToast(e instanceof Error ? e.message : "Não foi possível responder ao iFood.", "erro");
    }
  }

  return (
    <AdminPedidosView
      nomeLoja={nomeLoja}
      pedidos={pedidos}
      onAvancar={onAvancar}
      onEntrega={onEntrega}
      disputas={disputas}
      onResponderDisputa={onResponderDisputa}
    />
  );
}
