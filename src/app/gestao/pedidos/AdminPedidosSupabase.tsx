"use client";

import { useEffect, useState } from "react";
import { avancarStatusSupabase, buscarPedidosAdminSupabase } from "@/lib/data/pedidos-actions";
import { createClient } from "@/lib/supabase/client";
import { AdminPedidosView } from "./AdminPedidosView";
import type { PedidoAdmin, StatusPedido } from "@/lib/types";

export function AdminPedidosSupabase({ pedidosIniciais }: { pedidosIniciais: PedidoAdmin[] }) {
  const [pedidos, setPedidos] = useState(pedidosIniciais);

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
        .on("postgres_changes", { event: "*", schema: "public", table: "pedidos" }, async () => {
          if (!ativo) return;
          try {
            const atualizados = await buscarPedidosAdminSupabase();
            if (ativo) setPedidos(atualizados);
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
  }, []);

  async function onAvancar(pedidoId: string, novoStatus: StatusPedido) {
    const anterior = pedidos;
    setPedidos((atual) =>
      atual.map((p) => (p.id === pedidoId ? { ...p, status: novoStatus } : p)),
    );
    try {
      await avancarStatusSupabase(pedidoId, novoStatus);
    } catch (e) {
      setPedidos(anterior);
      console.error(e);
      alert("Não deu pra atualizar o status desse pedido. Tente de novo.");
    }
  }

  return <AdminPedidosView pedidos={pedidos} onAvancar={onAvancar} />;
}
