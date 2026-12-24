import { NextResponse } from "next/server";
import { validarAutenticidadeWebhookMercadoPago } from "@/lib/pagamento/mercadopago";
import { appMercadoPago, conexaoParaWebhook, conexoesAtivas, conexoesDaConta, consultarMercadoPago, type ConexaoMercadoPago } from "@/lib/pagamento/mp-conexao";
import { avisoDeOrder, ehUuid, lerOrderAprovada, valorConfere } from "@/lib/pagamento/mp-oauth";
import { ehReferenciaDePagamento, lerPagamentoAprovado } from "@/lib/pagamento/mercadopago-payments";
import { gravarTaxaMercadoPago } from "@/lib/pagamento/taxa";
import { registrarFalha } from "@/lib/saude/registrar";
import { createServiceRoleClient } from "@/lib/supabase/service-role";
import { avisarDepoisDoPagamento } from "@/lib/whatsapp/depois-do-pagamento";

interface Aviso {
  type?: string;
  action?: string;
  user_id?: string | number;
  data?: { id?: string | number; external_reference?: string; status?: string };
}

const ignorar = () => NextResponse.json({ ok: true, ignorado: true });
const tentarDeNovo = () => NextResponse.json({ error: "Tente de novo." }, { status: 500 });

/** Webhook ÚNICO do app OAuth. A assinatura cobre só `data.id`, request-id e ts: o resto do corpo serve de pista,
 * e tudo que decide (status, valor, pedido, desvinculação) é conferido na API com o token da conta. */
export async function POST(request: Request) {
  const app = appMercadoPago();
  if (!app) return NextResponse.json({ error: "Não configurado." }, { status: 404 });

  const aviso = (await request.json().catch(() => null)) as Aviso | null;
  if (!aviso) return NextResponse.json({ error: "JSON inválido." }, { status: 400 });

  const daUrl = new URL(request.url).searchParams.get("data.id");
  const doCorpo = aviso.data?.id === undefined ? null : String(aviso.data.id);
  const assinado = daUrl ?? doCorpo;
  const valida = validarAutenticidadeWebhookMercadoPago(
    app.webhookSecret,
    request.headers.get("x-signature"),
    request.headers.get("x-request-id"),
    assinado,
  );
  if (!valida || !assinado) return NextResponse.json({ error: "Assinatura inválida." }, { status: 401 });

  try {
    if (aviso.type === "mp-connect" || aviso.action?.startsWith("application.")) {
      if (aviso.action !== "application.deauthorized") return ignorar();
      return await desvincular([String(aviso.user_id ?? ""), assinado]);
    }
    if (aviso.type === "payment") return ehReferenciaDePagamento(assinado) ? await confirmarPagamento(aviso, assinado) : ignorar();
    if (!avisoDeOrder(aviso)) return ignorar();
    // o id da order na URL pode vir em minúsculas; o do corpo vale se for o mesmo
    const orderId = doCorpo?.toLowerCase() === assinado.toLowerCase() ? doCorpo : assinado;
    return await confirmar(await candidatas(aviso), orderId, aviso.data?.status === "processed");
  } catch (e) {
    console.error("webhook mercadopago (app):", e);
    return tentarDeNovo();
  }
}

/** Conexões que podem ser donas da order. O `user_id` do aviso pode não ser o da conta que recebe (no OAuth pode
 * vir o dono do app), então a loja do pedido citado no corpo também entra. Tudo isso é só pista: quem decide é a
 * order buscada na API. */
async function candidatas(aviso: Aviso): Promise<ConexaoMercadoPago[]> {
  const lista = aviso.user_id ? await conexoesDaConta(String(aviso.user_id)) : [];
  const citado = aviso.data?.external_reference;
  if (!ehUuid(citado)) return lista;
  const { data: pedido, error } = await createServiceRoleClient().from("pedidos").select("loja_id").eq("id", citado).maybeSingle();
  if (error) throw error;
  if (!pedido || lista.some((c) => c.loja_id === pedido.loja_id)) return lista;
  const daLoja = await conexaoParaWebhook(pedido.loja_id);
  return daLoja ? [...lista, daLoja] : lista;
}

/** Só desliga se o token realmente parou de valer (aviso forjado ou atrasado não derruba uma conexão boa). */
async function desvincular(ids: string[]) {
  const supabase = createServiceRoleClient();
  for (const id of new Set(ids.filter(Boolean))) {
    for (const c of await conexoesDaConta(id)) {
      if (c.desconectada_em) continue;
      const { status } = await consultarMercadoPago(c.access_token, "/users/me");
      // token ainda aceito (ou API fora): a revogação pode demorar a valer, então pede o reenvio
      if (status !== 401 && status !== 403) return tentarDeNovo();
      const { error } = await supabase.rpc("mercadopago_desconectar", { p_loja_id: c.loja_id });
      if (error) return tentarDeNovo();
    }
  }
  return NextResponse.json({ ok: true });
}

async function confirmar(conexoes: ConexaoMercadoPago[], orderId: string, dizPago: boolean) {
  let order: unknown = null;
  let dona: ConexaoMercadoPago | null = null;
  let temporario = false;
  for (const c of conexoes) {
    const r = await consultarMercadoPago(c.access_token, `/v1/orders/${encodeURIComponent(orderId)}`);
    if (r.dados) {
      order = r.dados;
      dona = c;
      break;
    }
    if (r.status !== 404 && r.status !== 400) temporario = true; // 400/404: não é dessa conta
  }
  if (!order || !dona) {
    if (temporario) return tentarDeNovo();
    if (dizPago) {
      await registrarFalha({ tipo: "webhook_pagamento", mensagem: "Aviso de pagamento aprovado que nenhuma conta conectada reconhece.", detalhe: { orderId } });
    }
    return ignorar();
  }

  const aprovada = lerOrderAprovada(order, orderId);
  if (!aprovada) return ignorar();
  return await confirmarPedido(dona, conexoes, orderId, aprovada);
}

/** Venda com comissão (API de Payments). O aviso não traz o pedido, e o `user_id` pode ser o do dono do app:
 * pergunta primeiro às contas do `user_id` e depois às demais. Pagamentos sem a nossa marca são ignorados. */
async function confirmarPagamento(aviso: Aviso, pagamentoId: string) {
  const doAviso = aviso.user_id ? await conexoesDaConta(String(aviso.user_id)) : [];
  const conexoes = [...doAviso, ...(await conexoesAtivas()).filter((a) => !doAviso.some((c) => c.loja_id === a.loja_id))];
  let temporario = false;
  for (const c of conexoes) {
    const r = await consultarMercadoPago(c.access_token, `/v1/payments/${pagamentoId}`);
    if (!r.dados) {
      // 401/403 pode ser o token da conta que recebeu: pede reenvio em vez de perder o pagamento
      if (r.status !== 404 && r.status !== 400) temporario = true;
      continue;
    }
    const aprovado = lerPagamentoAprovado(r.dados, pagamentoId);
    if (!aprovado) return ignorar();
    // o dono do app também enxerga o pagamento: só vale a conta que recebeu
    if (aprovado.recebedorId === c.mp_user_id) return await confirmarPedido(c, conexoes, pagamentoId, aprovado);
  }
  // não sabemos se é nosso (ou é nosso e nenhuma conta é a que recebeu): fica registrado
  await registrarFalha({ tipo: "webhook_pagamento", mensagem: "Aviso de pagamento que nenhuma conta conectada reconhece.", detalhe: { referencia: pagamentoId } });
  return temporario ? tentarDeNovo() : ignorar();
}

async function confirmarPedido(
  dona: ConexaoMercadoPago,
  conexoes: ConexaoMercadoPago[],
  referencia: string,
  aprovada: { pedidoId: string; totalCentavos: number },
) {
  const supabase = createServiceRoleClient();
  const { data: pedido, error: erroPedido } = await supabase
    .from("pedidos")
    .select("loja_id, valor_total, status")
    .eq("id", aprovada.pedidoId)
    .maybeSingle();
  if (erroPedido) return tentarDeNovo();
  // a conta que achou a order tem que ser a da loja do pedido
  if (!pedido || !conexoes.some((c) => c.loja_id === pedido.loja_id && c.mp_user_id === dona.mp_user_id)) return ignorar();

  const detalhe = { pedidoId: aprovada.pedidoId, gateway: "mercado_pago" };
  if (!valorConfere(aprovada.totalCentavos, pedido.valor_total)) {
    await registrarFalha({ tipo: "webhook_pagamento", lojaId: pedido.loja_id, mensagem: "Valor pago no Mercado Pago difere do pedido; não confirmei.", detalhe });
    return ignorar();
  }

  if (pedido.status === "cancelado") {
    await registrarFalha({ tipo: "webhook_pagamento", lojaId: pedido.loja_id, mensagem: "Pagamento aprovado de um pedido já cancelado: devolva o valor no Mercado Pago.", detalhe });
    return ignorar();
  }

  const { error } = await supabase.rpc("confirmar_pagamento_pedido", { p_id: aprovada.pedidoId, p_referencia: referencia });
  if (error) {
    await registrarFalha({ tipo: "webhook_pagamento", lojaId: pedido.loja_id, mensagem: `Mercado Pago aprovou o pagamento, mas não confirmei o pedido: ${error.message}`, detalhe });
    return tentarDeNovo();
  }
  await gravarTaxaMercadoPago(dona.access_token, referencia, aprovada.pedidoId, pedido.loja_id);
  avisarDepoisDoPagamento();
  return NextResponse.json({ ok: true });
}
