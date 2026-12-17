"use client";

// Escritas do estoque: todas por RPC, que confere no banco se o usuário é admin da loja do produto.

async function rpc(nome: string, args: Record<string, unknown>): Promise<void> {
  const { createClient } = await import("@/lib/supabase/client");
  const { error } = await createClient().rpc(nome, args);
  if (error) throw new Error(error.message);
}

export const ativarEstoque = (produtoId: string, contagem: number, minimo: number | null, prazoDias: number | null) =>
  rpc("estoque_ativar", { p_produto_id: produtoId, p_contagem: contagem, p_minimo: minimo, p_prazo_dias: prazoDias });

export const configurarEstoque = (produtoId: string, ativo: boolean, minimo: number | null, prazoDias: number | null) =>
  rpc("estoque_configurar", { p_produto_id: produtoId, p_ativo: ativo, p_minimo: minimo, p_prazo_dias: prazoDias });

/** `chave` é gerada por formulário aberto: repetir o envio com a mesma chave não duplica a movimentação. */
export const movimentarEstoque = (produtoId: string, tipo: "entrada" | "perda" | "ajuste", quantidade: number, motivo: string, chave: string) =>
  rpc("estoque_movimentar", { p_produto_id: produtoId, p_tipo: tipo, p_quantidade: quantidade, p_motivo: motivo, p_chave: chave });

/** Pedido pago sem estoque, depois que o lojista repôs: vai pro preparo e baixa o saldo. */
export const liberarPedidoPago = (pedidoId: string) => rpc("estoque_liberar_pedido_pago", { p_pedido_id: pedidoId });

/** O estorno é feito pelo lojista no painel do gateway; aqui só encerra o pedido. */
export const cancelarPedidoPago = (pedidoId: string) => rpc("atualizar_status_pedido", { p_id: pedidoId, p_novo_status: "cancelado" });

/** O lojista declara que já devolveu o dinheiro no painel do meio de pagamento. Nada é estornado por aqui. */
export const confirmarEstorno = (pedidoId: string) => rpc("estoque_confirmar_estorno", { p_pedido_id: pedidoId });

export const resolverSemVinculo = (id: number) => rpc("estoque_resolver_sem_vinculo", { p_id: id });

export const resolverCancelamentoEstoque = (pedidoId: string, produtoId: string, destino: "retorno" | "perda") =>
  rpc("estoque_resolver_cancelamento", { p_pedido_id: pedidoId, p_produto_id: produtoId, p_destino: destino });
