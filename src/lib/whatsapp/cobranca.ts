// Cobrança do pedido do WhatsApp: no máximo UMA cobrança viva por pedido (whatsapp_reservar_cobranca). Só servidor.
import { cobrarPedido } from "@/lib/pagamento/cobrar-pedido";
import { getConfiguracaoPagamentoSecreta } from "@/lib/pagamento/configuracao";
import { cancelarOrderMercadoPago } from "@/lib/pagamento/mercadopago";
import { consultarMercadoPago } from "@/lib/pagamento/mp-conexao";
import type { DadosCartao } from "@/lib/pagamento/tipos";
import { createServiceRoleClient } from "@/lib/supabase/service-role";

export type ResultadoCobranca =
  | { estado: "pix"; codigo: string }
  | { estado: "cartao"; status: "aprovado" | "recusado" | "em_analise"; mensagem: string | null }
  | { estado: "paga" | "ocupada" | "indisponivel" }
  | { estado: "falhou"; mensagem: string };

interface Reserva {
  acao: "nova" | "reusar" | "cancelar_pix" | "ocupada" | "paga" | "indisponivel";
  id?: string;
  chave?: string;
  qr_code?: string;
  referencia?: string | null;
}

// um Pix (PT15M no Mercado Pago)
const PIX_MS = 15 * 60_000;

/** true só quando o Mercado Pago confirma que aquele Pix não pode mais ser pago. Nunca decide pelo relógio. */
async function pixMorto(lojaId: string, orderId: string): Promise<boolean> {
  const token = (await getConfiguracaoPagamentoSecreta(lojaId)).mercadoPagoAccessToken;
  if (!token) return false;
  await cancelarOrderMercadoPago(token, orderId);
  const { dados } = await consultarMercadoPago(token, `/v1/orders/${encodeURIComponent(orderId)}`);
  const o = dados as { status?: string; status_detail?: string } | null;
  return !!o && (o.status === "canceled" || o.status === "failed" || o.status_detail === "expired");
}

export async function cobrarPedidoWhatsapp(pedidoId: string, metodo: "pix" | "cartao", cartao?: DadosCartao, cpf = ""): Promise<ResultadoCobranca> {
  const db = createServiceRoleClient();
  const { data: pedido, error } = await db
    .from("pedidos")
    .select("loja_id, cliente_id, taxa_entrega, cliente_nome_externo, cliente_celular_externo, canal, lojas!inner(nome)")
    .eq("id", pedidoId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!pedido || pedido.canal !== "whatsapp") return { estado: "indisponivel" };

  // o e-mail do pagador é o do cliente técnico da conversa
  const usuario = await db.auth.admin.getUserById(pedido.cliente_id);
  const email = usuario.data.user?.email;
  if (!email) throw new Error("Pedido do WhatsApp sem e-mail de cliente.");

  const reservar = async () => {
    const r = await db.rpc("whatsapp_reservar_cobranca", { p_pedido_id: pedidoId, p_tipo: metodo });
    if (r.error) throw new Error(r.error.message);
    return r.data as Reserva;
  };
  const marcar = async (id: string, campos: Record<string, unknown>) => {
    const r = await db.from("whatsapp_cobrancas").update({ ...campos, atualizado_em: new Date().toISOString() }).eq("id", id);
    if (r.error) console.error("[whatsapp] não marquei a cobrança", id, r.error.message);
  };

  let reserva = await reservar();
  if (reserva.acao === "cancelar_pix") {
    if (!reserva.referencia || !(await pixMorto(pedido.loja_id, reserva.referencia))) return { estado: "ocupada" };
    await marcar(reserva.id!, { status: "cancelada" });
    reserva = await reservar();
  }
  if (reserva.acao === "reusar") return { estado: "pix", codigo: reserva.qr_code! };
  if (reserva.acao !== "nova") return { estado: reserva.acao === "cancelar_pix" ? "ocupada" : reserva.acao };

  const lojas = pedido.lojas as unknown as { nome: string };
  const cobrado = await cobrarPedido({
    db,
    lojaId: pedido.loja_id,
    nomeLoja: lojas.nome,
    pedidoId,
    taxaEntregaCentavos: Math.round(Number(pedido.taxa_entrega) * 100),
    cliente: { nome: pedido.cliente_nome_externo || "Cliente WhatsApp", email, celular: pedido.cliente_celular_externo ?? "", cpf },
    metodo: metodo === "pix" ? "pix" : "credito",
    cartao,
    chaveIdempotencia: reserva.chave,
    // o mesmo pedido pode ser cobrado de novo: a reserva de estoque vence sozinha
    liberarReservaNaFalha: false,
  });
  if (!cobrado.ok) {
    // Pix que ninguém recebeu não pode ser pago; cartão sem resposta pode ter sido cobrado
    await marcar(reserva.id!, { status: cobrado.incerta && metodo === "cartao" ? "incerta" : "falhou" });
    return { estado: "falhou", mensagem: cobrado.erro };
  }
  const r = cobrado.resultado;
  if (r.tipo === "pix") {
    await marcar(reserva.id!, { status: "aberta", referencia: r.referenciaGateway, qr_code: r.qrCodeTexto, expira_em: new Date(Date.now() + PIX_MS).toISOString() });
    return { estado: "pix", codigo: r.qrCodeTexto };
  }
  const status = { aprovado: "aprovada", recusado: "recusada", em_analise: "em_analise" }[r.status];
  await marcar(reserva.id!, { status, referencia: r.referenciaGateway });
  return { estado: "cartao", status: r.status, mensagem: r.mensagem };
}
