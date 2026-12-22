import { describe, expect, it } from "vitest";
import { acaoDoPixPendente } from "./pix-pendente";

const pedido = (status: string, estoque_pendente_em: string | null = null) => ({ id: "a", status, estoque_pendente_em });

describe("carrinho depois do Pix", () => {
  it("só limpa quando o pedido pendente foi pago", () => {
    expect(acaoDoPixPendente("a", pedido("aguardando_pagamento"))).toBe("manter");
    for (const status of ["recebido", "em_preparo", "finalizado", "retirado"]) {
      expect(acaoDoPixPendente("a", pedido(status))).toBe("limpar");
    }
    expect(acaoDoPixPendente("a", pedido("aguardando_pagamento", "2026-12-22T10:00:00Z"))).toBe("limpar");
  });
  it("cancelado sem pagar mantém o carrinho; outro pedido não mexe em nada", () => {
    expect(acaoDoPixPendente("a", pedido("cancelado"))).toBe("esquecer");
    expect(acaoDoPixPendente("b", pedido("em_preparo"))).toBe("manter");
    expect(acaoDoPixPendente(null, pedido("em_preparo"))).toBe("manter");
  });
});
