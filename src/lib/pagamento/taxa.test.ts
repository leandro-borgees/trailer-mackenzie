// Regressão da taxa do Mercado Pago: aprovação posterior, taxa indisponível no 1º evento e reenvio do webhook.
import { afterEach, describe, expect, it, vi } from "vitest";

const rpc = vi.fn();
const insert = vi.fn();
vi.mock("@/lib/supabase/service-role", () => ({
  createServiceRoleClient: () => ({ rpc, from: () => ({ insert }) }),
}));

import { gravarTaxaMercadoPago, somarTaxasMercadoPago } from "./taxa";

const pagamento = (status: string, liquido: number) => ({ status, transaction_amount: 20, transaction_details: { net_received_amount: liquido } });
function responder(order: unknown, busca: unknown) {
  vi.stubGlobal("fetch", async (url: string) => ({ ok: true, json: async () => (String(url).includes("/search") ? busca : order) }));
}

afterEach(() => {
  vi.unstubAllGlobals();
  rpc.mockReset();
  insert.mockReset();
});

describe("somarTaxasMercadoPago", () => {
  it("calcula pelo líquido do pagamento aprovado", () => {
    expect(somarTaxasMercadoPago(pagamento("approved", 19.2))).toBe(0.8);
  });
  it("não inventa taxa para pagamento em análise ou pendente", () => {
    expect(somarTaxasMercadoPago(pagamento("in_process", 0))).toBeNull();
    expect(somarTaxasMercadoPago(pagamento("pending", 0))).toBeNull();
  });
  it("não trata líquido 0 como taxa de 100%", () => {
    expect(somarTaxasMercadoPago(pagamento("approved", 0))).toBeNull();
  });
  it("ignora a tentativa recusada ao lado da aprovada", () => {
    expect(somarTaxasMercadoPago({ results: [pagamento("rejected", 0), pagamento("approved", 19.2)] })).toBe(0.8);
  });
  it("ignora fee_details de pagamento não aprovado", () => {
    expect(somarTaxasMercadoPago({ status: "in_process", fee_details: [{ amount: 3 }] })).toBeNull();
  });
});

describe("gravarTaxaMercadoPago", () => {
  it("aprovação posterior: nada enquanto está em análise, grava quando aprova", async () => {
    rpc.mockResolvedValue({ error: null });
    responder({ status: "processing" }, { results: [pagamento("in_process", 0)] });
    expect(await gravarTaxaMercadoPago("t", "ORD1", "p1")).toBe("indisponivel");
    expect(rpc).not.toHaveBeenCalled();

    responder({ status: "processed" }, { results: [pagamento("approved", 19.2)] });
    expect(await gravarTaxaMercadoPago("t", "ORD1", "p1")).toBe("gravada");
    expect(rpc).toHaveBeenCalledWith("registrar_taxa_gateway", { p_pedido_id: "p1", p_taxa: 0.8 });
  });

  it("taxa indisponível no primeiro evento: não grava valor nenhum e registra o diagnóstico", async () => {
    responder({ status: "processed" }, { results: [] });
    expect(await gravarTaxaMercadoPago("t", "ORD1", "p1")).toBe("indisponivel");
    expect(rpc).not.toHaveBeenCalled();
    expect(insert).toHaveBeenCalledOnce();
  });

  it("reenvio do webhook manda o mesmo valor absoluto (o banco atribui, não soma)", async () => {
    rpc.mockResolvedValue({ error: null });
    responder({ status: "processed" }, { results: [pagamento("approved", 19.2)] });
    await gravarTaxaMercadoPago("t", "ORD1", "p1");
    await gravarTaxaMercadoPago("t", "ORD1", "p1");
    expect(rpc.mock.calls).toEqual([
      ["registrar_taxa_gateway", { p_pedido_id: "p1", p_taxa: 0.8 }],
      ["registrar_taxa_gateway", { p_pedido_id: "p1", p_taxa: 0.8 }],
    ]);
  });

  it("falha de rede não lança", async () => {
    vi.stubGlobal("fetch", async () => {
      throw new Error("timeout");
    });
    expect(await gravarTaxaMercadoPago("t", "ORD1", "p1")).toBe("indisponivel");
  });
});
