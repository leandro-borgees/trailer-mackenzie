// Cobrança de um pedido que já existe no banco. Usada pelo checkout do site e pelo atendimento do WhatsApp. Só servidor.
import type { SupabaseClient } from "@supabase/supabase-js";
import { createServiceRoleClient } from "@/lib/supabase/service-role";
import { registrarFalha } from "@/lib/saude/registrar";
import { criarCobranca } from "./gateway";
import { ErroPagamento, type ClientePagamento, type DadosCartao, type MetodoPagamento, type ResultadoCobranca } from "./tipos";

// valor gravado em pedidos.pagamento_gateway
const GATEWAY = "mercado_pago";

export interface PedidoParaCobrar {
  /** cliente Supabase que enxerga o pedido (o do usuário logado no site; service_role no WhatsApp) */
  db: SupabaseClient;
  lojaId: string;
  nomeLoja: string;
  pedidoId: string;
  taxaEntregaCentavos: number;
  cliente: ClientePagamento;
  metodo: MetodoPagamento;
  cartao?: DadosCartao;
  chaveIdempotencia?: string;
  /** false quando o MESMO pedido pode ser cobrado de novo (WhatsApp) */
  liberarReservaNaFalha: boolean;
}

export type Cobrado =
  | { ok: true; resultado: ResultadoCobranca }
  /** incerta: a cobrança pode ter acontecido (timeout ou erro 5xx do gateway) */
  | { ok: false; status: 500 | 502; erro: string; incerta: boolean };

/** Melhor esforço: cobrança que não vai acontecer solta a reserva de estoque sem esperar os 20 min. */
async function liberarReservaEstoque(pedidoId: string) {
  try {
    await createServiceRoleClient().rpc("estoque_liberar_reserva", { p_pedido_id: pedidoId });
  } catch (e) {
    console.error("liberar reserva de estoque:", e);
  }
}

export async function cobrarPedido(p: PedidoParaCobrar): Promise<Cobrado> {
  const { db, pedidoId } = p;
  const [{ data: pedido, error: erroBuscaPedido }, { data: itens, error: erroItens }] = await Promise.all([
    db.from("pedidos").select("valor_total").eq("id", pedidoId).single(),
    db.from("pedido_itens").select("produto_id, nome_produto_no_momento, quantidade, preco_no_momento").eq("pedido_id", pedidoId),
  ]);
  if (erroBuscaPedido || erroItens || !pedido) {
    return { ok: false, status: 500, erro: "Não foi possível carregar o pedido criado.", incerta: false };
  }

  try {
    const resultado = await criarCobranca(p.lojaId, {
      pedidoId,
      nomeLoja: p.nomeLoja,
      valorCentavos: Math.round(Number(pedido.valor_total) * 100),
      itens: [
        ...itens.map((i) => ({
          produtoId: i.produto_id,
          nome: i.nome_produto_no_momento,
          quantidade: i.quantidade,
          precoCentavos: Math.round(Number(i.preco_no_momento) * 100),
        })),
        // a taxa entra como uma linha da cobrança, pra soma dos itens bater com o valor total
        ...(p.taxaEntregaCentavos > 0 ? [{ produtoId: "taxa-entrega", nome: "Taxa de entrega", quantidade: 1, precoCentavos: p.taxaEntregaCentavos }] : []),
      ],
      cliente: p.cliente,
      metodo: p.metodo,
      cartao: p.cartao,
      ...(p.chaveIdempotencia && { chaveIdempotencia: p.chaveIdempotencia }),
    });
    if (p.liberarReservaNaFalha && resultado.tipo === "cartao" && resultado.status === "recusado") await liberarReservaEstoque(pedidoId);
    return { ok: true, resultado };
  } catch (e) {
    console.error("pagamento/criar: falha ao criar cobrança", { pedidoId, metodo: p.metodo }, e);
    // só com recusa explícita do gateway: num timeout a cobrança pode existir, e a reserva vence sozinha
    if (p.liberarReservaNaFalha && e instanceof ErroPagamento) await liberarReservaEstoque(pedidoId);
    const erro = e instanceof ErroPagamento ? e.message : "Não foi possível processar o pagamento.";
    await registrarFalha({
      tipo: "cobranca",
      lojaId: p.lojaId,
      mensagem: e instanceof Error ? e.message : String(e),
      detalhe: { pedidoId, gateway: GATEWAY, metodo: p.metodo },
    });
    return { ok: false, status: 502, erro, incerta: !(e instanceof ErroPagamento) || (e.status ?? 0) >= 500 };
  }
}
