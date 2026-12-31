"use client";

// Impressão automática das comandas, ativa em qualquer tela da Gestão. É o único lugar que imprime
// sozinho: vale a preferência deste aparelho (Gestão > Impressão ou Pedidos).
import { useEffect, useRef } from "react";
import { buscarPedidosAdminSupabase } from "@/lib/data/pedidos-actions";
import { novosParaImprimir } from "@/lib/impressao/auto";
import { imprimirComanda } from "@/lib/impressao/comanda";
import { chaveAutoImprimir } from "@/lib/impressao/config";
import { EVENTO_FILA_MUDOU } from "@/lib/pedidos/eventos";
import { createClient } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/supabase/is-configured";

export function AutoImpressao({ lojaId, lojaSlug, nomeLoja }: { lojaId: string; lojaSlug: string; nomeLoja: string }) {
  const primeira = useRef(true);

  useEffect(() => {
    if (!isSupabaseConfigured) return;
    const chaveImpressos = `trailler:impressos:${lojaSlug}`;

    async function olhar() {
      const { data, error } = await createClient().from("pedidos").select("id, status, recebimento_pendente").eq("loja_id", lojaId).in("status", ["recebido", "em_preparo"]);
      if (error || !data) return;
      let vistos: string[] = [];
      let ligado = false;
      try {
        vistos = JSON.parse(localStorage.getItem(chaveImpressos) ?? "[]");
        ligado = localStorage.getItem(chaveAutoImprimir(lojaSlug)) === "1";
      } catch {
        return; // sem localStorage não há como saber o que já saiu
      }
      // a pagar na entrega só sai na impressora depois do aceite
      const prontos = data.filter((p) => !(p.status === "recebido" && p.recebimento_pendente));
      const r = novosParaImprimir(prontos.map((p) => p.id as string), vistos, primeira.current, ligado);
      primeira.current = false;
      const pedidos = r.imprimir.length ? await buscarPedidosAdminSupabase(lojaId) : [];
      // marca antes de imprimir: falha de impressora não vira comanda repetida
      localStorage.setItem(chaveImpressos, JSON.stringify(r.vistos));
      for (const id of r.imprimir) {
        const pedido = pedidos.find((p) => p.id === id);
        if (!pedido) continue;
        try {
          // rápido: impressão automática não pode travar ~20 s por pedido esperando o QZ
          // responder (sem ninguém olhando pra perceber e cair pra reserva na hora).
          await imprimirComanda(pedido, nomeLoja, undefined, { rapido: true });
        } catch (e) {
          // um pedido sem QZ configurado/conectado não pode travar os próximos da fila
          console.error("impressão automática falhou:", e);
        }
      }
    }

    // uma olhada por vez, também entre abas deste aparelho
    const reconciliar = () => {
      const rodar = () => olhar().catch((e) => console.error("impressão automática:", e));
      return navigator.locks ? navigator.locks.request(`impressao:${lojaSlug}`, rodar) : rodar();
    };
    void reconciliar();
    const intervalo = setInterval(reconciliar, 30_000);
    window.addEventListener(EVENTO_FILA_MUDOU, reconciliar);
    return () => {
      clearInterval(intervalo);
      window.removeEventListener(EVENTO_FILA_MUDOU, reconciliar);
    };
  }, [lojaId, lojaSlug, nomeLoja]);

  return null;
}
