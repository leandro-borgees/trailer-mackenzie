"use client";

import { useEffect, useState } from "react";
import { PhoneShell } from "@/components/ui/PhoneShell";
import { TopBackButton } from "@/components/ui/TopBackButton";
import { Timeline } from "@/components/ui/Timeline";
import { formatMoney } from "@/lib/format";
import { isSupabaseConfigured } from "@/lib/supabase/is-configured";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/cn";
import type { PedidoComItens, StatusPedido } from "@/lib/types";

const mensagens: Record<string, string> = {
  aguardando_pagamento: "Confirmando seu pagamento...",
  recebido: "Recebemos seu pedido!",
  em_preparo: "Seu pedido está sendo preparado com carinho.",
  finalizado: "Seu pedido está pronto! Pode vir buscar.",
  cancelado: "Esse pedido foi cancelado.",
};

export function PedidoTrackingView({ pedido: pedidoInicial }: { pedido: PedidoComItens }) {
  const [pedido, setPedido] = useState(pedidoInicial);
  const cancelado = pedido.status === "cancelado";

  useEffect(() => {
    if (!isSupabaseConfigured) return;

    let desmontado = false;
    const supabase = createClient();
    let canal: ReturnType<typeof supabase.channel> | undefined;

    // espera a sessão resolver antes de assinar — senão o "join" do canal sai
    // sem token de acesso e o RLS trata a conexão como anônima, sem erro
    // nenhum (só não recebe evento algum). Ver src/lib/supabase/client.ts.
    supabase.auth.getSession().then(() => {
      if (desmontado) return;
      canal = supabase
        .channel(`pedido-detalhe-${crypto.randomUUID()}`)
        .on(
          "postgres_changes",
          { event: "UPDATE", schema: "public", table: "pedidos", filter: `id=eq.${pedidoInicial.id}` },
          (payload) => {
            const novoStatus = payload.new.status as StatusPedido;
            setPedido((atual) => ({ ...atual, status: novoStatus }));
          },
        )
        .subscribe((status, err) => {
          if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") console.error("realtime pedido:", status, err);
        });
    });

    return () => {
      desmontado = true;
      if (canal) supabase.removeChannel(canal);
    };
  }, [pedidoInicial.id]);

  return (
    <PhoneShell>
      <div className="pb-10">
        <div className="px-5 pt-4.5 pb-1">
          <TopBackButton href="/pedido" variant="inline" />
        </div>
        <h1 className="mt-3 mb-1 text-center font-display text-2xl font-bold">Seu pedido</h1>
        <p className="mb-7 text-center text-[0.85rem] text-ink-soft">
          Pedido #{pedido.id} · Trailer do Erivan · Vila Mackenzie
        </p>

        <div
          className={cn(
            "mx-5 mb-7 rounded-2xl px-4.5 py-4 text-center text-[0.95rem] font-extrabold shadow-[0_1px_2px_rgba(34,30,28,.04)]",
            cancelado ? "bg-red-tint text-red" : "bg-green-tint text-green",
          )}
        >
          {mensagens[pedido.status]}
        </div>

        {!cancelado && <Timeline status={pedido.status} />}

        <div className="cartao-suave mx-5 rounded-2xl px-4.5 py-4">
          <div className="mb-2 text-[0.9rem] font-extrabold">Itens do pedido</div>
          {pedido.itens.map((item) => (
            <div key={item.id} className="flex justify-between py-1 text-[0.9rem] text-ink-soft">
              <span>
                {item.quantidade}x {item.nome_produto_no_momento}
              </span>
              <span>{formatMoney(item.preco_no_momento * item.quantidade)}</span>
            </div>
          ))}
          <div className="my-2.5 h-px bg-line" />
          <div className="flex justify-between text-[0.95rem] font-extrabold">
            <span>Total:</span>
            <span>{formatMoney(pedido.valor_total)}</span>
          </div>
        </div>
      </div>
    </PhoneShell>
  );
}
