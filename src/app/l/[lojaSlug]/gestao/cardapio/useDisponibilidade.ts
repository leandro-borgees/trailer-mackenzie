"use client";

import type { Dispatch, SetStateAction } from "react";
import { useToast } from "@/components/ui/toast/toast-context";
import { atualizarDisponibilidadeSupabase } from "@/lib/data/produtos-admin";
import { sincronizarDisponibilidadeIfood } from "@/lib/data/integracoes-actions";
import { isSupabaseConfigured } from "@/lib/supabase/is-configured";
import { modoDemo } from "@/lib/mock/demo/modo";
import type { Produto } from "@/lib/types";

/** Pausar e voltar a vender: avisa o iFood por conta, grava e permite desfazer. Usado no Cardápio e em Disponibilidade. */
export function useDisponibilidade(produtos: Produto[], setProdutos: Dispatch<SetStateAction<Produto[]>>) {
  const { mostrarToast } = useToast();

  // o "Desfazer" do aviso passa por aqui de novo: avisa os marketplaces antes de gravar
  async function mudarDisponivel(alvo: Produto, novoValor: boolean, comDesfazer: boolean) {
    const id = alvo.id;
    setProdutos((atual) => atual.map((p) => (p.id === id ? { ...p, disponivel_hoje: novoValor } : p)));
    if (modoDemo || !isSupabaseConfigured) {
      mostrarToast(novoValor ? "Item à venda de novo" : "Item pausado", "sucesso", comDesfazer ? { rotulo: "Desfazer", aoClicar: () => mudarDisponivel(alvo, !novoValor, false) } : undefined);
      return;
    }
    try {
      // marketplaces: resultado POR CONTA (uma falha não bloqueia as outras nem a mudança aqui)
      let semAviso = false;
      const contas = await sincronizarDisponibilidadeIfood(id, novoValor).catch((e) => {
        console.error(e);
        semAviso = true;
        return [];
      });
      await atualizarDisponibilidadeSupabase(id, novoValor);
      const ruins = contas.filter((c) => c.estado !== "confirmado");
      if (semAviso) mostrarToast(`${novoValor ? "Voltou a vender" : "Pausado"} aqui, mas não consegui avisar o iFood. Confira no iFood.`, "erro");
      else if (ruins.length > 0) mostrarToast(ruins.map((c) => `${c.conta}: ${c.estado === "manual" ? "ação manual necessária" : "falhou"}`).join(" · "), "erro");
      else mostrarToast(novoValor ? "Item à venda de novo" : "Item pausado", "sucesso", comDesfazer ? { rotulo: "Desfazer", aoClicar: () => mudarDisponivel(alvo, !novoValor, false) } : undefined);
    } catch (e) {
      setProdutos((atual) => atual.map((p) => (p.id === id ? { ...p, disponivel_hoje: !novoValor } : p)));
      console.error(e);
      mostrarToast(e instanceof Error && alvo.ifood_item_id ? e.message : "Não deu pra atualizar a disponibilidade. Tente de novo.", "erro");
    }
  }

  return function alternar(id: string) {
    const alvo = produtos.find((p) => p.id === id);
    if (alvo) mudarDisponivel(alvo, !alvo.disponivel_hoje, true);
  };
}
