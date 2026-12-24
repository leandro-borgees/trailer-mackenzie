// Pedido do site aguardando pagamento: mostrar o mesmo Pix, gerar outro no MESMO pedido ou cancelar. Só servidor.
import { createHash } from "node:crypto";
import { getLojaAberta } from "@/lib/data/loja-config";
import { createServiceRoleClient } from "@/lib/supabase/service-role";
import { cobrarPedido } from "./cobrar-pedido";
import { getConfiguracaoPagamentoSecreta, lojaRecebePagamento } from "./configuracao";
import { consultarCobranca, matarCobranca, temPagamentoVivo, type Situacao } from "./situacao-cobranca";

// depois disso o pedido não recebe cobrança nova (preço e estoque podem ter mudado)
const VALIDADE_PEDIDO_MS = 60 * 60_000;

export type Retomada =
  | { estado: "pix"; qrCodeTexto: string; qrCodeImagemUrl: string | null; total: number }
  | { estado: "confirmando" | "cancelado" | "pago" }
  | { estado: "recusado"; erro: string; status: 404 | 409 | 502; refazer?: boolean };

const recusado = (erro: string, status: 404 | 409 | 502 = 409, refazer = false): Retomada => ({ estado: "recusado", erro, status, ...(refazer && { refazer }) });

/** Mesmo pedido e mesma cobrança anterior = mesma chave, no formato de UUID que o Mercado Pago já recebe. */
export function chaveDaCobranca(pedidoId: string, referencia: string | null): string {
  const h = createHash("sha256").update(`site-${pedidoId}-${referencia ?? "0"}`).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20, 32)}`;
}

export async function retomarPedido(p: { pedidoId: string; acao: "pix" | "cancelar"; userId: string; email: string }): Promise<Retomada> {
  const db = createServiceRoleClient();
  const { data: pedido, error } = await db
    .from("pedidos")
    .select("loja_id, cliente_id, status, origem, canal, estoque_pendente_em, valor_total, cupom_desconto, taxa_entrega, criado_em, pagamento_referencia, lojas!inner(nome)")
    .eq("id", p.pedidoId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!pedido || pedido.cliente_id !== p.userId || pedido.origem !== "proprio" || pedido.canal) return recusado("Pedido não encontrado.", 404);
  if (pedido.status === "cancelado") return { estado: "cancelado" };
  if (pedido.status !== "aguardando_pagamento" || pedido.estoque_pendente_em) return { estado: "pago" };

  const token = (await getConfiguracaoPagamentoSecreta(pedido.loja_id)).mercadoPagoAccessToken;
  if (!token) return recusado("A loja não está recebendo pagamentos agora. Fale com ela.");
  const referencia = pedido.pagamento_referencia as string | null;
  let cobranca: Situacao | null = null;
  if (referencia) cobranca = await consultarCobranca(token, referencia);
  else {
    const vivo = await temPagamentoVivo(token, p.pedidoId);
    if (vivo !== false) cobranca = { estado: vivo ? "analise" : "desconhecida" };
  }

  if (cobranca?.estado === "paga") return p.acao === "pix" ? { estado: "confirmando" } : recusado("Este pedido já foi pago. Aguarde a confirmação.");
  if (cobranca?.estado === "analise") return recusado("Há um pagamento em análise neste pedido. Aguarde alguns minutos.");
  if (cobranca?.estado === "desconhecida") return recusado("Não consegui conferir o pagamento no Mercado Pago. Tente de novo em instantes.", 502);

  // muda o pedido só se ninguém pagou, cancelou ou gerou outra cobrança no meio do caminho
  const atualizar = async (campos: Record<string, unknown>) => {
    const q = db.from("pedidos").update(campos).eq("id", p.pedidoId).eq("cliente_id", p.userId).eq("status", "aguardando_pagamento").is("estoque_pendente_em", null);
    const r = await (referencia ? q.eq("pagamento_referencia", referencia) : q.is("pagamento_referencia", null)).select("id");
    if (r.error) throw new Error(r.error.message);
    return r.data.length === 1;
  };

  if (p.acao === "cancelar") {
    if (cobranca?.estado === "pagavel" && !(await matarCobranca(token, referencia!))) return recusado("Não consegui cancelar o Pix no Mercado Pago. Tente de novo.", 502);
    return (await atualizar({ status: "cancelado", atualizado_em: new Date().toISOString() })) ? { estado: "cancelado" } : recusado("O pedido mudou. Atualize a tela.");
  }

  const total = Number(pedido.valor_total);
  if (cobranca?.estado === "pagavel") {
    if (cobranca.totalCentavos === Math.round(total * 100)) return { estado: "pix", qrCodeTexto: cobranca.qrCodeTexto, qrCodeImagemUrl: cobranca.qrCodeImagemUrl, total };
    if (!(await matarCobranca(token, referencia!))) return recusado("Não consegui trocar o Pix antigo. Tente de novo.", 502);
  }

  const antigo = "Este pedido não recebe um Pix novo. Cancele e faça o pedido de novo.";
  // com cupom o total pode mudar por outro pedido: não gera cobrança nova
  if (Date.now() - Date.parse(pedido.criado_em) > VALIDADE_PEDIDO_MS || Number(pedido.cupom_desconto) > 0) return recusado(antigo, 409, true);
  if (!(await getLojaAberta(pedido.loja_id))) return recusado("A loja está fechada agora.");
  if (!(await lojaRecebePagamento(pedido.loja_id))) return recusado("A loja não está recebendo pagamentos agora.");

  const { data: perfil } = await db.from("perfis").select("nome, sobrenome, celular").eq("id", p.userId).maybeSingle();
  if (!perfil) return recusado("Perfil não encontrado.");
  const cobrado = await cobrarPedido({
    db,
    lojaId: pedido.loja_id,
    nomeLoja: (pedido.lojas as unknown as { nome: string }).nome,
    pedidoId: p.pedidoId,
    taxaEntregaCentavos: Math.round(Number(pedido.taxa_entrega ?? 0) * 100),
    cliente: { nome: `${perfil.nome} ${perfil.sobrenome}`, email: p.email, celular: perfil.celular, cpf: "" },
    metodo: "pix",
    // dois toques ao mesmo tempo usam a mesma chave e não viram duas cobranças
    chaveIdempotencia: chaveDaCobranca(p.pedidoId, referencia),
    liberarReservaNaFalha: false,
  });
  if (!cobrado.ok || cobrado.resultado.tipo !== "pix") return recusado(cobrado.ok ? "Não foi possível gerar o Pix." : cobrado.erro, 502);
  const r = cobrado.resultado;
  if (!(await atualizar({ pagamento_referencia: r.referenciaGateway, pagamento_metodo: "pix" }))) {
    // outro toque pode ter gravado esta mesma cobrança: aí o código continua valendo
    const { data: agora } = await db.from("pedidos").select("pagamento_referencia, status").eq("id", p.pedidoId).maybeSingle();
    if (agora?.pagamento_referencia !== r.referenciaGateway || agora.status !== "aguardando_pagamento") {
      await matarCobranca(token, r.referenciaGateway);
      return recusado("O pedido mudou. Atualize a tela.");
    }
  }
  return { estado: "pix", qrCodeTexto: r.qrCodeTexto, qrCodeImagemUrl: r.qrCodeImagemUrl, total };
}
