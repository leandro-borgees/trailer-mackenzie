import crypto from "node:crypto";
import type { ClientePagamento, CobrancaCartaoResultado, CobrancaPixResultado, CriarCobrancaInput } from "./tipos";
import { ErroPagamento } from "./tipos";

const BASE_URL = "https://api.mercadopago.com";

// Mercado Pago não tem sandbox separado: usa o mesmo endpoint com um
// access token de teste (gerado no painel), que simula pagamentos sem
// mexer com dinheiro de verdade.
async function chamarMercadoPago<T>(accessToken: string, caminho: string, corpo: unknown, chave?: string): Promise<T> {
  if (!accessToken) throw new ErroPagamento("Mercado Pago não configurado — cadastre o token em Gestão > Pagamentos.");

  const resposta = await fetch(`${BASE_URL}${caminho}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
      // evita reprocessar a mesma cobrança em caso de retry de rede.
      "X-Idempotency-Key": chave ?? crypto.randomUUID(),
    },
    body: JSON.stringify(corpo),
  });

  const dados = await resposta.json().catch(() => null);
  if (!resposta.ok) {
    // a API de Orders devolve os erros em `errors: [{ code, message, details }]`
    // (a de Payments usa `message`/`error` na raiz) — cobre os dois formatos.
    const erroOrder = Array.isArray(dados?.errors) ? dados.errors[0] : null;
    const detalhes = Array.isArray(erroOrder?.details) ? erroOrder.details.join("; ") : "";
    const mensagem =
      [erroOrder?.code, erroOrder?.message, detalhes].filter(Boolean).join(" — ") || dados?.message || dados?.error;
    console.error(`mercadopago ${caminho}: status ${resposta.status}`, JSON.stringify(dados));
    throw new ErroPagamento(mensagem || `Mercado Pago recusou a requisição (status ${resposta.status}).`, resposta.status);
  }
  return dados as T;
}

function clienteParaMercadoPago(cliente: ClientePagamento) {
  const cpfLimpo = cliente.cpf.replace(/\D/g, "");
  return {
    email: cliente.email,
    // pagamento com cartão salvo pode chegar sem CPF (o customer já tem o
    // dele registrado no Mercado Pago desde a primeira compra) — manda só
    // o e-mail nesse caso, em vez de um CPF vazio que a API rejeitaria.
    ...(cpfLimpo && { identification: { type: "CPF", number: cpfLimpo } }),
  };
}

interface RespostaOrderMercadoPago {
  id: string;
  status: string;
  status_detail?: string;
  transactions?: {
    payments?: Array<{
      id: string;
      status: string;
      status_detail?: string;
    }>;
  };
}

interface RespostaOrderPixMercadoPago extends RespostaOrderMercadoPago {
  transactions?: {
    payments?: Array<{
      id: string;
      status: string;
      status_detail?: string;
      // na API de Orders o QR vem dentro de payment_method (não em
      // point_of_interaction, que é o formato da API de Payments).
      payment_method?: { qr_code?: string; qr_code_base64?: string };
    }>;
  };
}

export async function criarCobrancaPixMercadoPago(
  accessToken: string,
  input: CriarCobrancaInput,
): Promise<CobrancaPixResultado> {
  const resposta = await chamarMercadoPago<RespostaOrderPixMercadoPago>(accessToken, "/v1/orders", {
    type: "online",
    total_amount: (input.valorCentavos / 100).toFixed(2),
    external_reference: input.pedidoId,
    processing_mode: "automatic",
    payer: clienteParaMercadoPago(input.cliente),
    transactions: {
      payments: [
        {
          amount: (input.valorCentavos / 100).toFixed(2),
          payment_method: { id: "pix", type: "bank_transfer" },
          expiration_time: "PT15M",
        },
      ],
    },
  }, input.chaveIdempotencia);

  const pagamento = resposta.transactions?.payments?.[0];
  const dadosPix = pagamento?.payment_method;
  if (!dadosPix?.qr_code) {
    console.error("mercadopago: order criada sem qr_code", JSON.stringify(resposta));
    throw new ErroPagamento("Não foi possível gerar o código Pix. Tente de novo.");
  }

  return {
    tipo: "pix",
    referenciaGateway: resposta.id,
    qrCodeTexto: dadosPix.qr_code,
    qrCodeImagemUrl: dadosPix.qr_code_base64 ? `data:image/png;base64,${dadosPix.qr_code_base64}` : null,
  };
}

export async function criarCobrancaCartaoMercadoPago(
  accessToken: string,
  input: CriarCobrancaInput,
): Promise<CobrancaCartaoResultado> {
  if (!input.cartao) throw new ErroPagamento("Dados do cartão ausentes.");

  const resposta = await chamarMercadoPago<RespostaOrderMercadoPago>(accessToken, "/v1/orders", {
    type: "online",
    total_amount: (input.valorCentavos / 100).toFixed(2),
    external_reference: input.pedidoId,
    processing_mode: "automatic",
    payer: clienteParaMercadoPago(input.cliente),
    transactions: {
      payments: [
        {
          amount: (input.valorCentavos / 100).toFixed(2),
          payment_method: {
            // a Orders API exige a bandeira; sem ela devolve "missing properties: id"
            ...(input.cartao.bandeira && { id: input.cartao.bandeira }),
            type: input.metodo === "debito" ? "debit_card" : "credit_card",
            token: input.cartao.criptografado,
            installments: input.cartao.parcelas,
          },
        },
      ],
    },
  }, input.chaveIdempotencia);

  const pagamento = resposta.transactions?.payments?.[0];
  const statusPagamento = pagamento?.status ?? resposta.status;
  const status: CobrancaCartaoResultado["status"] =
    statusPagamento === "processed" || statusPagamento === "accredited"
      ? "aprovado"
      : statusPagamento === "rejected" || statusPagamento === "cancelled"
        ? "recusado"
        : "em_analise";

  return {
    tipo: "cartao",
    referenciaGateway: resposta.id,
    status,
    mensagem: pagamento?.status_detail ?? null,
  };
}

/** Confere o header x-signature (formato "ts=...,v1=...") — manifest é
 * "id:{dataId};request-id:{xRequestId};ts:{ts};" assinado com HMAC-SHA256
 * usando o secret configurado em Webhooks > Configurar notificação. */
export function validarAutenticidadeWebhookMercadoPago(
  secret: string,
  xSignature: string | null,
  xRequestId: string | null,
  dataId: string | null,
): boolean {
  if (!secret || !xSignature || !dataId) return false;

  const partes = Object.fromEntries(
    xSignature.split(",").map((p) => {
      const [chave, valor] = p.split("=");
      return [chave.trim(), valor?.trim()];
    }),
  );
  const ts = partes.ts;
  const v1Recebido = partes.v1;
  if (!ts || !v1Recebido) return false;

  const partesManifest = [`id:${dataId.toLowerCase()}`];
  if (xRequestId) partesManifest.push(`request-id:${xRequestId}`);
  partesManifest.push(`ts:${ts}`);
  const manifest = `${partesManifest.join(";")};`;

  const v1Esperado = crypto.createHmac("sha256", secret).update(manifest).digest("hex");
  return v1Esperado === v1Recebido;
}

/** Cancela uma order ainda não paga (Pix esperando). Não lança: quem decide é a consulta feita depois. */
export async function cancelarOrderMercadoPago(accessToken: string, orderId: string): Promise<void> {
  try {
    await chamarMercadoPago(accessToken, `/v1/orders/${encodeURIComponent(orderId)}/cancel`, undefined);
  } catch (e) {
    console.error("mercadopago: não cancelei a order", orderId, e instanceof Error ? e.message : e);
  }
}
