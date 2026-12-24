import { describe, expect, it } from "vitest";
import { classificarCobranca } from "./situacao-cobranca";

describe("classificarCobranca", () => {
  it("lê o Pix pendente de order e de payment", () => {
    expect(classificarCobranca({ status: "action_required", total_amount: "20.00", transactions: { payments: [{ payment_method: { qr_code: "A" } }] } })).toMatchObject({ estado: "pagavel", qrCodeTexto: "A", totalCentavos: 2000 });
    expect(classificarCobranca({ status: "pending", transaction_amount: 5, point_of_interaction: { transaction_data: { qr_code: "B" } } })).toMatchObject({ estado: "pagavel", totalCentavos: 500 });
  });
  it("separa paga, morta, em análise e desconhecida", () => {
    expect(classificarCobranca({ status: "processed" }).estado).toBe("paga");
    expect(classificarCobranca({ status: "expired" }).estado).toBe("morta");
    expect(classificarCobranca({ status: "action_required", status_detail: "expired" }).estado).toBe("morta");
    expect(classificarCobranca({ status: "in_process" }).estado).toBe("analise");
    expect(classificarCobranca(null).estado).toBe("desconhecida");
  });
});
