import { describe, expect, it } from "vitest";
import { acaoDoPixPendente, descontarPagos } from "./pix-pendente";

const pedido = (status: string, estoque_pendente_em: string | null = null, id = "a") => ({ id, status, estoque_pendente_em });
const pendentes = [
  { id: "a", itens: { x: 2 } },
  { id: "b", itens: { x: 2 } },
];

describe("carrinho depois do Pix", () => {
  it("qualquer Pix pendente pago desconta, mesmo que outro tenha sido gerado depois", () => {
    expect(acaoDoPixPendente(pendentes, pedido("aguardando_pagamento"))).toBe("manter");
    for (const status of ["recebido", "em_preparo", "finalizado", "retirado"]) {
      expect(acaoDoPixPendente(pendentes, pedido(status))).toBe("descontar");
      expect(acaoDoPixPendente(pendentes, pedido(status, null, "b"))).toBe("descontar");
    }
    expect(acaoDoPixPendente(pendentes, pedido("aguardando_pagamento", "2026-12-22T10:00:00Z"))).toBe("descontar");
  });
  it("cancelado sem pagar mantém o carrinho; outro pedido não mexe em nada", () => {
    expect(acaoDoPixPendente(pendentes, pedido("cancelado"))).toBe("esquecer");
    expect(acaoDoPixPendente(pendentes, pedido("em_preparo", null, "c"))).toBe("manter");
    expect(acaoDoPixPendente([], pedido("em_preparo"))).toBe("manter");
  });
  it("só tira o que foi pago: item novo e quantidade a mais ficam", () => {
    const carrinho = [
      { k: "x", quantidade: 3 },
      { k: "y", quantidade: 1 },
    ];
    expect(descontarPagos(carrinho, { x: 2 }, (i) => i.k)).toEqual([
      { k: "x", quantidade: 1 },
      { k: "y", quantidade: 1 },
    ]);
    expect(descontarPagos([{ k: "x", quantidade: 2 }], { x: 2 }, (i) => i.k)).toEqual([]);
    expect(descontarPagos([{ k: "y", quantidade: 1 }], { x: 2 }, (i) => i.k)).toEqual([{ k: "y", quantidade: 1 }]);
  });
});
