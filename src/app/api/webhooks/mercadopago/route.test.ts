import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  assinaturaOk: true,
  status: 200,
  pagamento: {} as Record<string, unknown>,
  rpc: vi.fn(async () => ({ error: null })),
  falha: vi.fn(),
}));
const PEDIDO = "11111111-1111-4111-8111-111111111111";

vi.mock("@/lib/pagamento/mercadopago", () => ({ validarAutenticidadeWebhookMercadoPago: () => m.assinaturaOk }));
vi.mock("@/lib/pagamento/mp-conexao", () => {
  const loja = { loja_id: "L", mp_user_id: "55", access_token: "tok" };
  return {
    appMercadoPago: () => ({ webhookSecret: "s" }),
    conexoesDaConta: async () => [], // o user_id do aviso é o do dono do app
    conexoesAtivas: async () => [loja],
    conexaoParaWebhook: async () => loja,
    consultarMercadoPago: async () => ({ status: m.status, dados: m.status === 200 ? m.pagamento : null }),
  };
});
vi.mock("@/lib/supabase/service-role", () => ({
  createServiceRoleClient: () => ({ rpc: m.rpc, from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { loja_id: "L", valor_total: 20 }, error: null }) }) }) }) }),
}));
vi.mock("@/lib/pagamento/taxa", () => ({ gravarTaxaMercadoPago: async () => "gravada" }));
vi.mock("@/lib/saude/registrar", () => ({ registrarFalha: m.falha }));
vi.mock("@/lib/whatsapp/depois-do-pagamento", () => ({ avisarDepoisDoPagamento: () => {} }));

import { POST } from "./route";

const avisar = () =>
  POST(new Request("https://x.test/api/webhooks/mercadopago?data.id=123", { method: "POST", body: JSON.stringify({ type: "payment", user_id: 999, data: { id: "123" } }) }));

beforeEach(() => {
  m.assinaturaOk = true;
  m.status = 200;
  m.pagamento = { id: 123, status: "approved", currency_id: "BRL", collector_id: 55, transaction_amount: 20, external_reference: PEDIDO, metadata: { mv_comissao_centavos: 85 } };
  m.rpc.mockClear();
  m.falha.mockClear();
});

describe("webhook de pagamento (venda com comissão)", () => {
  it("confirma mesmo com o user_id do dono do app", async () => {
    expect((await avisar()).status).toBe(200);
    expect(m.rpc).toHaveBeenCalledWith("confirmar_pagamento_pedido", { p_id: PEDIDO, p_referencia: "123" });
  });

  it("não confirma valor divergente nem pagamento sem a nossa marca", async () => {
    m.pagamento.transaction_amount = 1;
    await avisar();
    expect(m.falha).toHaveBeenCalled();
    m.pagamento = { ...m.pagamento, transaction_amount: 20, metadata: {} };
    await avisar();
    expect(m.rpc).not.toHaveBeenCalled();
  });

  it("token recusado pede reenvio e registra; assinatura ruim é 401", async () => {
    m.status = 401;
    expect((await avisar()).status).toBe(500);
    expect(m.falha).toHaveBeenCalled();
    m.assinaturaOk = false;
    expect((await avisar()).status).toBe(401);
    expect(m.rpc).not.toHaveBeenCalled();
  });
});
