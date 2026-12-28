"use client";

import { podeAdiantar } from "@/lib/pedidos/otimista";
import { useCallback, useEffect, useRef, useState } from "react";
import { avancarEntregaSupabase, avancarStatusSupabase, buscarPedidosAdminSupabase } from "@/lib/data/pedidos-actions";
import { buscarDisputasPendentesSupabase, responderDisputaIfood } from "@/lib/data/disputas-client";
import { createClient } from "@/lib/supabase/client";
import { useToast } from "@/components/ui/toast/toast-context";
import { AdminPedidosView, type OperacaoPedido } from "./AdminPedidosView";
import { falhasObsoletas } from "@/lib/pedidos/quadro";
import type { ContaParaNome } from "@/lib/integracoes/nomes";
import type { Disputa, PedidoAdmin, StatusPedido } from "@/lib/types";

const mensagensStatus: Partial<Record<StatusPedido, string>> = {
  finalizado: "Pedido pronto",
  retirado: "Pedido concluído",
  cancelado: "Pedido cancelado",
};

/** O estado persistido do pedido mudou desde que este operador viu o card? */
async function mudouNoBanco(p: PedidoAdmin): Promise<boolean> {
  const { data, error } = await createClient().from("pedidos").select("*").eq("id", p.id).maybeSingle();
  if (error) throw new Error("Sem conexão pra conferir o pedido. Tente de novo.");
  if (!data) return true;
  return data.status !== p.status || (data.entrega_status === "a_caminho") !== (p.entrega_status === "a_caminho") || !!data.saiu_em !== !!p.saiu_em;
}

export function AdminPedidosSupabase({
  lojaId,
  nomeLoja,
  pedidosIniciais,
  disputasIniciais = [],
  atalho = null,
  contas = [],
  entregaIfood = false,
}: {
  contas?: ContaParaNome[];
  entregaIfood?: boolean;
  atalho?: "atencao" | "coleta" | "expedicao" | null;
  lojaId: string;
  nomeLoja: string;
  pedidosIniciais: PedidoAdmin[];
  disputasIniciais?: Disputa[];
}) {
  const [pedidos, setPedidos] = useState(pedidosIniciais);
  const [disputas, setDisputas] = useState(disputasIniciais);
  const [operacoes, setOperacoes] = useState<Record<string, OperacaoPedido>>({});
  const [desconectado, setDesconectado] = useState(false);
  const { mostrarToast } = useToast();
  const emVoo = useRef(new Set<string>());
  // mudança mostrada antes da resposta; fica por cima mesmo que uma recarga traga o status velho
  const [adiantado, setAdiantado] = useState<Record<string, { status: StatusPedido }>>({});
  // como o pedido estava quando a ação falhou, pra descartar a falha se ele mudar
  const [falhouEm, setFalhouEm] = useState<Record<string, { status: string; entrega_status?: string | null }>>({});
  const obsoletas = new Set(falhasObsoletas(falhouEm, pedidos));
  const operacoesValidas = Object.fromEntries(
    Object.entries(operacoes).filter(([id, op]) => op.estado !== "falhou" || !obsoletas.has(id)),
  );
  // cada recarga ganha um número: resposta antiga que chega depois de uma nova é descartada.
  const seqPedidos = useRef(0);
  const seqDisputas = useRef(0);

  const recarregarPedidos = useCallback(async () => {
    const seq = ++seqPedidos.current;
    try {
      const atualizados = await buscarPedidosAdminSupabase(lojaId);
      if (seq === seqPedidos.current) setPedidos(atualizados);
    } catch (e) {
      console.error(e);
    }
  }, [lojaId]);

  const recarregarDisputas = useCallback(async () => {
    const seq = ++seqDisputas.current;
    try {
      const pendentes = await buscarDisputasPendentesSupabase(lojaId);
      if (seq === seqDisputas.current) setDisputas(pendentes);
    } catch (e) {
      console.error(e);
    }
  }, [lojaId]);

  useEffect(() => {
    let ativo = true;
    const supabase = createClient();
    let canal: ReturnType<typeof supabase.channel> | undefined;

    const recarregarTudo = () => {
      recarregarPedidos();
      recarregarDisputas();
    };
    const aoVoltar = () => {
      if (document.visibilityState === "visible") recarregarTudo();
    };
    const offline = () => setDesconectado(true);
    const online = () => {
      recarregarTudo();
      // se o canal caiu, o aviso só some quando ele voltar (SUBSCRIBED).
      if (canal?.state === "joined") setDesconectado(false);
    };
    window.addEventListener("offline", offline);
    window.addEventListener("online", online);
    document.addEventListener("visibilitychange", aoVoltar);

    // espera a sessão resolver antes de assinar — senão o "join" do canal sai
    // sem token de acesso e o RLS trata a conexão como anônima, sem erro
    // nenhum (só não recebe evento algum). Ver src/lib/supabase/client.ts.
    supabase.auth.getSession().then(() => {
      if (!ativo) return;
      canal = supabase
        // nome único por montagem — evita reaproveitar um canal que o Strict
        // Mode (dev) ainda está desinscrevendo de forma assíncrona.
        .channel(`pedidos-lista-admin-${crypto.randomUUID()}`)
        .on("postgres_changes", { event: "*", schema: "public", table: "pedidos", filter: `loja_id=eq.${lojaId}` }, () => {
          if (ativo) recarregarPedidos();
        })
        // pedido de cancelamento do cliente (iFood): entra/sai da lista na hora
        .on("postgres_changes", { event: "*", schema: "public", table: "ifood_disputas", filter: `loja_id=eq.${lojaId}` }, () => {
          if (ativo) recarregarDisputas();
        })
        .subscribe((status) => {
          if (!ativo) return;
          if (status === "SUBSCRIBED") {
            setDesconectado(false);
            // cobre o que mudou antes de assinar ou enquanto a conexão esteve caída
            recarregarTudo();
          } else {
            setDesconectado(true);
          }
        });
    });

    return () => {
      ativo = false;
      window.removeEventListener("offline", offline);
      window.removeEventListener("online", online);
      document.removeEventListener("visibilitychange", aoVoltar);
      if (canal) supabase.removeChannel(canal);
    };
  }, [lojaId, recarregarPedidos, recarregarDisputas]);

  /** Uma ação por pedido de cada vez. O card só muda de etapa depois que o servidor confirma,
   * e uma falha só afeta o card desse pedido. */
  async function executar(
    pedido: PedidoAdmin,
    acao: () => Promise<void>,
    patch: Partial<PedidoAdmin>,
    mensagem: string,
  ) {
    const id = pedido.id;
    if (emVoo.current.has(id)) return;
    emVoo.current.add(id);
    setOperacoes((o) => ({ ...o, [id]: { estado: "enviando" } }));
    const limpar = () =>
      setOperacoes((o) => {
        const resto = { ...o };
        delete resto[id];
        return resto;
      });
    try {
      if (await mudouNoBanco(pedido)) {
        limpar();
        mostrarToast("Esse pedido já foi atualizado por outra pessoa. Confira a fila.", "erro");
        recarregarPedidos();
        return;
      }
      await acao();
      // aplica só neste pedido; a recarga logo abaixo traz o dado persistido
      setPedidos((atual) => atual.map((p) => (p.id === id ? { ...p, ...patch, atualizado_em: new Date().toISOString() } : p)));
      limpar();
      mostrarToast(pedido.origem === "ifood" ? `${mensagem} (confirmado)` : mensagem);
      recarregarPedidos();
    } catch (e) {
      console.error(e);
      const erro = e instanceof Error && e.message ? e.message : "Não deu pra atualizar esse pedido.";
      recarregarPedidos();
      // se o banco mostra que o pedido andou mesmo assim, não oferece repetir
      if (await mudouNoBanco(pedido).catch(() => false)) limpar();
      else {
        setFalhouEm((f) => ({ ...f, [id]: { status: pedido.status, entrega_status: pedido.entrega_status } }));
        setOperacoes((o) => ({
          ...o,
          [id]: { estado: "falhou", erro, repetir: () => void executar(pedido, acao, patch, mensagem) },
        }));
      }
      mostrarToast(erro, "erro");
    } finally {
      emVoo.current.delete(id);
    }
  }

  function onAvancar(pedidoId: string, novoStatus: StatusPedido, motivoCancelamento?: string) {
    const pedido = pedidos.find((p) => p.id === pedidoId);
    if (!pedido) return;
    if (emVoo.current.has(pedidoId)) return;
    const adiantar = podeAdiantar(pedido, novoStatus);
    if (adiantar) setAdiantado((a) => ({ ...a, [pedidoId]: { status: novoStatus } }));
    void executar(
      pedido,
      () => avancarStatusSupabase(pedidoId, novoStatus, pedido.origem, motivoCancelamento),
      { status: novoStatus },
      mensagensStatus[novoStatus] ?? "Pedido atualizado",
    ).finally(() => {
      // deu certo: o patch já está na lista. Falhou: sai e o pedido volta para onde estava
      if (adiantar) setAdiantado((a) => Object.fromEntries(Object.entries(a).filter(([id]) => id !== pedidoId)));
    });
  }

  function onEntrega(pedidoId: string, novo: "a_caminho" | "entregue") {
    const pedido = pedidos.find((p) => p.id === pedidoId);
    if (!pedido) return;
    void executar(
      pedido,
      () => avancarEntregaSupabase(pedidoId, novo, pedido.origem),
      { status: novo === "entregue" ? "retirado" : "finalizado", entrega_status: novo },
      novo === "a_caminho" ? "Pedido saiu para entrega" : "Pedido entregue",
    );
  }

  async function onDefinirResponsavel(pedidoId: string, nome: string, visto: string | null): Promise<boolean> {
    const { data, error } = await createClient().rpc("pedido_definir_responsavel", { p_id: pedidoId, p_nome: nome, p_visto: visto });
    recarregarPedidos();
    if (error) {
      console.error(error);
      mostrarToast(error.message || "Não deu pra salvar o entregador. Tente de novo.", "erro");
      return false;
    }
    const r = data as { status: "ok" | "mudou"; responsavel: string | null };
    if (r.status === "mudou") {
      mostrarToast(r.responsavel ? `Outra pessoa já definiu o entregador: ${r.responsavel}. Confira antes de trocar.` : "Outra pessoa removeu o entregador. Confira antes de salvar.", "erro");
      return false;
    }
    setPedidos((atual) => atual.map((p) => (p.id === pedidoId ? { ...p, entrega_dados: { ...p.entrega_dados, responsavel: r.responsavel } } : p)));
    mostrarToast(r.responsavel ? "Entregador definido" : "Entregador removido");
    return true;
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
    recarregarDisputas();
  }

  return (
    <AdminPedidosView
      contas={contas}
      entregaIfood={entregaIfood}
      nomeLoja={nomeLoja}
      atalho={atalho}
      pedidos={Object.keys(adiantado).length ? pedidos.map((p) => (adiantado[p.id] ? { ...p, ...adiantado[p.id] } : p)) : pedidos}
      onAvancar={onAvancar}
      onEntrega={onEntrega}
      onDefinirResponsavel={onDefinirResponsavel}
      operacoes={operacoesValidas}
      desconectado={desconectado}
      disputas={disputas}
      onResponderDisputa={onResponderDisputa}
    />
  );
}
