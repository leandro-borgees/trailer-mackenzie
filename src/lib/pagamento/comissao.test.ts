import { afterEach, describe, expect, it, vi } from "vitest";

const conf = vi.hoisted(() => ({ oauth: true as boolean }));
vi.mock("./configuracao", () => ({
  getConfiguracaoPagamentoSecreta: async () => ({ mercadoPagoAccessToken: "tok", mercadoPagoWebhookSecret: null, conexaoOAuth: conf.oauth ? { publicKey: "pk", userId: "55" } : null }),
}));
vi.mock("@/lib/supabase/service-role", () => ({ createServiceRoleClient: () => ({ from: () => ({ select: () => ({ limit: async () => ({ error: null }) }) }) }) }));

import { comissaoConfiguradaCentavos } from "./comissao";
import { criarCobranca } from "./gateway";
import { cancelarPagamentoMercadoPago, lerPagamentoAprovado, separarTaxas } from "./mercadopago-payments";

const input = { pedidoId: "11111111-1111-4111-8111-111111111111", nomeLoja: "L", valorCentavos: 2000, itens: [], cliente: { nome: "A", email: "a@x.com", celular: "1", cpf: "" }, metodo: "pix" as const };

async function chamada(valor = input.valorCentavos) {
  const fetchMock = vi.fn().mockResolvedValue({
    ok: true,
    json: async () => ({ id: 123, transactions: { payments: [{ payment_method: { qr_code: "o" } }] }, point_of_interaction: { transaction_data: { qr_code: "p" } } }),
  });
  vi.stubGlobal("fetch", fetchMock);
  const r = await criarCobranca("loja", { ...input, valorCentavos: valor });
  const [url, init] = fetchMock.mock.calls[0];
  return { url: url as string, corpo: JSON.parse(init.body), r };
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  conf.oauth = true;
});

describe("comissão da plataforma", () => {
  it("env ausente, zero ou inválida = desligada", () => {
    for (const v of [undefined, "", "0", "-5", "abc", "1.5"]) expect(comissaoConfiguradaCentavos(v)).toBe(0);
    expect(comissaoConfiguradaCentavos("85")).toBe(85);
  });

  it("segue em Orders sem env, com token colado, na conta do dono ou com comissão >= total", async () => {
    expect((await chamada()).url).toContain("/v1/orders");
    vi.stubEnv("MERCADOPAGO_COMISSAO_CENTAVOS", "85");
    expect((await chamada(85)).url).toContain("/v1/orders");
    vi.stubEnv("MERCADOPAGO_DONO_USER_ID", "55");
    expect((await chamada()).url).toContain("/v1/orders");
    vi.stubEnv("MERCADOPAGO_DONO_USER_ID", "");
    conf.oauth = false;
    const semOAuth = await chamada();
    expect(semOAuth.url).toContain("/v1/orders");
    expect(semOAuth.corpo).not.toHaveProperty("application_fee");
  });

  it("com comissão usa Payments com application_fee", async () => {
    vi.stubEnv("MERCADOPAGO_COMISSAO_CENTAVOS", "85");
    const { url, corpo, r } = await chamada();
    expect(url).toContain("/v1/payments");
    expect(corpo).toMatchObject({ transaction_amount: 20, application_fee: 0.85, payment_method_id: "pix", external_reference: input.pedidoId });
    expect(r).toMatchObject({ referenciaGateway: "123", qrCodeTexto: "p" });
  });

  it("cartão salvo vai com o customer, e Pix é cancelado por PUT", async () => {
    vi.stubEnv("MERCADOPAGO_COMISSAO_CENTAVOS", "85");
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ id: 9, status: "approved" }) });
    vi.stubGlobal("fetch", fetchMock);
    const r = await criarCobranca("loja", { ...input, metodo: "credito", cartao: { criptografado: "tk", parcelas: 1, bandeira: "visa", clienteId: "c-1" } });
    expect(JSON.parse(fetchMock.mock.calls[0][1].body).payer).toMatchObject({ type: "customer", id: "c-1", email: "a@x.com" });
    expect(r).toMatchObject({ tipo: "cartao", status: "aprovado" });
    await cancelarPagamentoMercadoPago("tok", "9");
    expect(fetchMock.mock.calls[1][0]).toContain("/v1/payments/9");
    expect(fetchMock.mock.calls[1][1]).toMatchObject({ method: "PUT", body: JSON.stringify({ status: "cancelled" }) });
  });

  const pago = {
    id: 123, status: "approved", currency_id: "BRL", collector_id: 55, transaction_amount: 20, external_reference: input.pedidoId,
    metadata: { mv_comissao_centavos: 85 },
    fee_details: [{ type: "mercadopago_fee", amount: 0.2, fee_payer: "collector" }, { type: "application_fee", amount: 0.85, fee_payer: "collector" }],
  };

  it("separa a taxa do MP da comissão, sem somar duas vezes", () => {
    expect(separarTaxas(pago)).toEqual({ taxa: 0.2, comissao: 0.85 });
    expect(separarTaxas({ ...pago, fee_details: [], transaction_details: { net_received_amount: 18.95 } })).toEqual({ taxa: 0.2, comissao: 0.85 });
    expect(separarTaxas({ ...pago, status: "pending" })).toBeNull();
    // MP não listou a comissão: vale só o que saiu da conta, não o que foi pedido
    const soMp = { ...pago, fee_details: [pago.fee_details[0]] };
    expect(separarTaxas({ ...soMp, transaction_details: { net_received_amount: 19.8 } })).toEqual({ taxa: 0.2, comissao: 0 });
    expect(separarTaxas(soMp)).toBeNull();
  });

  it("só confirma pagamento nosso, aprovado, sem estorno e do id notificado", () => {
    expect(lerPagamentoAprovado(pago, "123")).toEqual({ pedidoId: input.pedidoId, totalCentavos: 2000, recebedorId: "55" });
    expect(lerPagamentoAprovado(pago, "124")).toBeNull();
    expect(lerPagamentoAprovado({ ...pago, metadata: {} }, "123")).toBeNull();
    expect(lerPagamentoAprovado({ ...pago, status_detail: "partially_refunded" }, "123")).toBeNull();
    expect(lerPagamentoAprovado({ ...pago, status: "pending" }, "123")).toBeNull();
  });
});
