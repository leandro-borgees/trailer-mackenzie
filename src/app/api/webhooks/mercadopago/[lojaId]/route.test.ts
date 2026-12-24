import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  status: 200,
  order: {} as Record<string, unknown>,
  pedido: {} as Record<string, unknown>,
  rpc: vi.fn(async () => ({ error: null })),
  falha: vi.fn(),
}));
const PEDIDO = "11111111-1111-4111-8111-111111111111";

vi.mock("@/lib/pagamento/mercadopago", () => ({ validarAutenticidadeWebhookMercadoPago: () => true }));
vi.mock("@/lib/pagamento/configuracao", () => ({ getConfiguracaoPagamentoSecreta: async () => ({ mercadoPagoAccessToken: "t", mercadoPagoWebhookSecret: "s" }) }));
vi.mock("@/lib/pagamento/mp-conexao", () => ({ consultarMercadoPago: async () => ({ status: m.status, dados: m.status === 200 ? m.order : null }) }));
vi.mock("@/lib/supabase/service-role", () => ({
  createServiceRoleClient: () => ({
    rpc: m.rpc,
    from: (t: string) => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: t === "pedidos" ? m.pedido : null, error: null }) }) }) }),
  }),
}));
vi.mock("@/lib/pagamento/taxa", () => ({ gravarTaxaMercadoPago: async () => "gravada" }));
vi.mock("@/lib/saude/registrar", () => ({ registrarFalha: m.falha }));
vi.mock("@/lib/whatsapp/depois-do-pagamento", () => ({ avisarDepoisDoPagamento: () => {} }));

import { POST } from "./route";

const avisar = () =>
  POST(new Request("https://x.test/api/webhooks/mercadopago/L?data.id=ord1", { method: "POST", body: JSON.stringify({ data: { id: "ORD1", status: "processed", external_reference: "outro" } }) }), {
    params: Promise.resolve({ lojaId: "L" }),
  });

beforeEach(() => {
  m.status = 200;
  m.order = { id: "ORD1", status: "processed", total_amount: "20.00", external_reference: PEDIDO };
  m.pedido = { loja_id: "L", valor_total: 20, status: "aguardando_pagamento" };
  m.rpc.mockClear();
  m.falha.mockClear();
});

describe("webhook antigo do Mercado Pago", () => {
  it("confirma o pedido que a API informa, não o do corpo", async () => {
    expect((await avisar()).status).toBe(200);
    expect(m.rpc).toHaveBeenCalledWith("confirmar_pagamento_pedido", { p_id: PEDIDO, p_referencia: "ORD1" });
  });

  it("não confirma order pendente, valor diferente, outra loja nem pedido cancelado", async () => {
    m.order.status = "action_required";
    await avisar();
    m.order.status = "processed";
    m.pedido.valor_total = 25;
    await avisar();
    m.pedido = { loja_id: "OUTRA", valor_total: 20 };
    expect((await avisar()).status).toBe(400);
    m.pedido = { loja_id: "L", valor_total: 20, status: "cancelado" };
    await avisar();
    expect(m.rpc).not.toHaveBeenCalled();
    expect(m.falha).toHaveBeenCalledTimes(2);
  });

  it("falha na consulta pede reenvio", async () => {
    m.status = 503;
    expect((await avisar()).status).toBe(500);
    expect(m.rpc).not.toHaveBeenCalled();
  });
});
