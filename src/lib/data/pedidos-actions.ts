"use client";

import { lerSemCobertura } from "@/lib/pedidos/sem-cobertura";
import type { ItemCarrinho } from "@/lib/cart/cart-context";
import type { OrigemPedido, PedidoAdmin, StatusPedido } from "@/lib/types";
import { idsDeClientes, montarPedidosAdmin } from "@/lib/pedidos/montar-admin";

export async function criarPedidoSupabase(lojaId: string, itens: ItemCarrinho[]): Promise<string> {
  const { createClient } = await import("@/lib/supabase/client");
  const supabase = createClient();

  const { data, error } = await supabase.rpc("criar_pedido", {
    p_loja_id: lojaId,
    p_itens: itens.map((i) => ({
      produto_id: i.produto.id,
      tamanho_id: i.tamanho?.id ?? null,
      quantidade: i.quantidade,
      observacoes: i.observacoes.trim() || null,
    })),
  });
  if (error) throw error;
  return data as string;
}

export interface MotivoCancelamentoIfood {
  codigo: string;
  descricao: string;
}

/** Motivos de cancelamento que o iFood aceita pro pedido (o lojista escolhe um antes de cancelar). */
export async function buscarMotivosCancelamentoIfood(pedidoId: string): Promise<MotivoCancelamentoIfood[]> {
  const resposta = await fetch(`/api/integracoes/ifood/cancelamento-motivos?pedidoId=${encodeURIComponent(pedidoId)}`);
  const dados = await resposta.json().catch(() => ({}));
  if (!resposta.ok) throw new Error(dados.error ?? "Não foi possível buscar os motivos no iFood.");
  return dados.motivos as MotivoCancelamentoIfood[];
}

/** Guarda o motivo do cancelamento de pedido do site ou do balcão. Melhor esforço: o pedido já foi cancelado. */
export async function registrarMotivoCancelamento(pedidoId: string, motivo: string): Promise<void> {
  const { createClient } = await import("@/lib/supabase/client");
  const { error } = await createClient().rpc("pedido_motivo_cancelamento", { p_pedido_id: pedidoId, p_motivo: motivo });
  if (error) console.error("motivo do cancelamento:", error.message);
}

export async function avancarStatusSupabase(
  pedidoId: string,
  novoStatus: StatusPedido,
  origem?: OrigemPedido,
  motivoCancelamento?: string,
): Promise<void> {
  // pedido da 99Food: o servidor avisa a 99Food primeiro e só então grava aqui.
  if (origem === "99food") {
    const resposta = await fetch("/api/integracoes/99food/pedido-status", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pedidoId, novoStatus, motivoCancelamento }),
    });
    if (!resposta.ok) {
      const dados = await resposta.json().catch(() => ({}));
      throw new Error(dados.error ?? "Falha ao atualizar o pedido na 99Food.");
    }
    return;
  }

  // pedido do iFood: o servidor avisa o iFood primeiro e só então grava aqui.
  if (origem === "ifood") {
    const resposta = await fetch("/api/integracoes/ifood/pedido-status", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pedidoId, novoStatus, motivoCancelamento }),
    });
    if (!resposta.ok) {
      const dados = await resposta.json().catch(() => ({}));
      throw new Error(dados.error ?? "Falha ao atualizar o pedido no iFood.");
    }
    return;
  }

  const { createClient } = await import("@/lib/supabase/client");
  const supabase = createClient();

  const { error } = await supabase.rpc("atualizar_status_pedido", {
    p_id: pedidoId,
    p_novo_status: novoStatus,
  });
  if (error) throw error;
  if (novoStatus === "cancelado" && motivoCancelamento) await registrarMotivoCancelamento(pedidoId, motivoCancelamento);
}

/** Entrega própria: marca "saiu para entrega" / "entregue" (a função do banco confere a ordem e que quem chama é admin da loja). */
export async function avancarEntregaSupabase(
  pedidoId: string,
  novo: "a_caminho" | "entregue",
  origem?: OrigemPedido,
): Promise<void> {
  // pedido do iFood com entrega da loja: o servidor manda o dispatch ao iFood antes de gravar aqui.
  if (origem === "ifood") {
    const resposta = await fetch("/api/integracoes/ifood/pedido-status", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pedidoId, novoStatus: novo }),
    });
    if (!resposta.ok) {
      const dados = await resposta.json().catch(() => ({}));
      throw new Error(dados.error ?? "Falha ao atualizar a entrega no iFood.");
    }
    return;
  }

  const { createClient } = await import("@/lib/supabase/client");
  const supabase = createClient();
  const { error } = await supabase.rpc("atualizar_entrega_pedido", { p_id: pedidoId, p_entrega_status: novo });
  if (error) throw error;

  // melhor esforço: se o aviso falhar, a entrega já está gravada
  if (novo === "a_caminho") {
    fetch("/api/pedidos/avisar-entrega", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pedidoId }),
    }).catch(() => {});
  }
}

/** Mesma consulta de src/lib/data/pedidos.ts (getPedidosAdmin), só que via
 * cliente do navegador — usada pra atualizar a lista sozinha quando chega
 * pedido novo em tempo real (Realtime não entrega itens/nome do cliente
 * juntos, então recarrega a lista inteira a cada mudança). */
export async function buscarPedidosAdminSupabase(lojaId: string): Promise<PedidoAdmin[]> {
  const { createClient } = await import("@/lib/supabase/client");
  const supabase = createClient();

  const { data: pedidos, error } = await supabase
    .from("vw_pedidos_admin")
    .select("*")
    .eq("loja_id", lojaId)
    .order("criado_em", { ascending: false });
  if (error) throw error;
  if (!pedidos || pedidos.length === 0) return [];

  const ids = pedidos.map((p) => p.id);
  const clienteIds = idsDeClientes(pedidos);

  const [{ data: itens, error: erroItens }, { data: perfis, error: erroPerfis }, { data: pendencias }, semCobertura] = await Promise.all([
    supabase.from("pedido_itens").select("*").in("pedido_id", ids),
    clienteIds.length
      ? supabase.from("perfis").select("id, nome, sobrenome, celular").in("id", clienteIds)
      : Promise.resolve({ data: [], error: null }),
    // pendência de estoque é informação extra: se a leitura falhar, a fila segue sem ela
    supabase.from("estoque_sem_vinculo").select("pedido_id, nome").in("pedido_id", ids).is("resolvido_em", null),
    lerSemCobertura(supabase, ids),
  ]);
  if (erroItens) throw erroItens;
  if (erroPerfis) throw erroPerfis;

  return montarPedidosAdmin(pedidos, itens ?? [], perfis ?? [], (pendencias ?? []) as { pedido_id: string; nome: string }[], semCobertura);
}
