import { NextResponse } from "next/server";
import { validarAutenticidadeWebhookMercadoPago } from "@/lib/pagamento/mercadopago";
import { appMercadoPago, conexoesDaConta, consultarMercadoPago, type ConexaoMercadoPago } from "@/lib/pagamento/mp-conexao";
import { lerOrderAprovada, valorConfere } from "@/lib/pagamento/mp-oauth";
import { gravarTaxaMercadoPago } from "@/lib/pagamento/taxa";
import { registrarFalha } from "@/lib/saude/registrar";
import { createServiceRoleClient } from "@/lib/supabase/service-role";

interface Aviso {
  type?: string;
  action?: string;
  user_id?: string | number;
  data?: { id?: string | number };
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
    if (!aviso.user_id) return ignorar();
    // o id da order na URL pode vir em minúsculas; o do corpo vale se for o mesmo
    const orderId = doCorpo?.toLowerCase() === assinado.toLowerCase() ? doCorpo : assinado;
    return await confirmar(await conexoesDaConta(String(aviso.user_id)), orderId);
  } catch (e) {
    console.error("webhook mercadopago (app):", e);
    return tentarDeNovo();
  }
}

/** Só desliga se o token realmente parou de valer (aviso forjado ou atrasado não derruba uma conexão boa). */
async function desvincular(ids: string[]) {
  const supabase = createServiceRoleClient();
  for (const id of new Set(ids.filter(Boolean))) {
    for (const c of await conexoesDaConta(id)) {
      if (c.desconectada_em) continue;
      const { status } = await consultarMercadoPago(c.access_token, "/users/me");
      if (status >= 500 || status === 429) return tentarDeNovo();
      if (status !== 401 && status !== 403) continue;
      const { error } = await supabase.rpc("mercadopago_desconectar", { p_loja_id: c.loja_id });
      if (error) return tentarDeNovo();
    }
  }
  return NextResponse.json({ ok: true });
}

async function confirmar(conexoes: ConexaoMercadoPago[], orderId: string) {
  let order: unknown = null;
  let token = "";
  let temporario = false;
  for (const c of conexoes) {
    const r = await consultarMercadoPago(c.access_token, `/v1/orders/${encodeURIComponent(orderId)}`);
    if (r.dados) {
      order = r.dados;
      token = c.access_token;
      break;
    }
    if (r.status !== 404) temporario = true;
  }
  if (!order) return temporario ? tentarDeNovo() : ignorar();

  const aprovada = lerOrderAprovada(order, orderId);
  if (!aprovada) return ignorar();

  const supabase = createServiceRoleClient();
  const { data: pedido, error: erroPedido } = await supabase
    .from("pedidos")
    .select("loja_id, valor_total")
    .eq("id", aprovada.pedidoId)
    .maybeSingle();
  if (erroPedido) return tentarDeNovo();
  if (!pedido || !conexoes.some((c) => c.loja_id === pedido.loja_id)) return ignorar();

  const detalhe = { pedidoId: aprovada.pedidoId, gateway: "mercado_pago" };
  if (!valorConfere(aprovada.totalCentavos, pedido.valor_total)) {
    await registrarFalha({ tipo: "webhook_pagamento", lojaId: pedido.loja_id, mensagem: "Valor pago no Mercado Pago difere do pedido; não confirmei.", detalhe });
    return ignorar();
  }

  const { error } = await supabase.rpc("confirmar_pagamento_pedido", { p_id: aprovada.pedidoId, p_referencia: orderId });
  if (error) {
    await registrarFalha({ tipo: "webhook_pagamento", lojaId: pedido.loja_id, mensagem: `Mercado Pago aprovou o pagamento, mas não confirmei o pedido: ${error.message}`, detalhe });
    return tentarDeNovo();
  }
  await gravarTaxaMercadoPago(token, orderId, aprovada.pedidoId, pedido.loja_id);
  return NextResponse.json({ ok: true });
}
