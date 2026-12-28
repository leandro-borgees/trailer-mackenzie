import { describe, expect, it } from "vitest";
import { aparelhosParaEnviar, montarAviso } from "./aviso-pedido";

const base = { id: "abc", numero: 1023, origem: "proprio", valor_total: 45 };

describe("montarAviso", () => {
  it("site", () =>
    expect(montarAviso(base, "x", "novo")).toEqual({ titulo: "Pedido novo #1023", corpo: "TeiFood · R$ 45,00", url: "/l/x/gestao/pedidos", tag: "pedido-abc" }));
  it("canais", () => {
    expect(montarAviso({ ...base, origem: "ifood", origem_codigo: "4821" }, "x", "novo")).toMatchObject({ titulo: "Pedido novo #4821", corpo: "iFood · R$ 45,00" });
    expect(montarAviso({ ...base, canal: "whatsapp" }, "x", "novo").corpo).toBe("WhatsApp · R$ 45,00");
  });
  it("sem estoque", () =>
    expect(montarAviso(base, "x", "sem_estoque")).toMatchObject({ titulo: "Pedido #1023 precisa de você", corpo: "Pago, mas sem estoque · R$ 45,00" }));
  it("um pedido não apaga o aviso do outro", () =>
    expect(montarAviso({ ...base, id: "def" }, "x", "novo").tag).not.toBe(montarAviso(base, "x", "novo").tag));
});

describe("aparelhosParaEnviar", () => {
  it("só admin atual, um envio por aparelho", () => {
    const i = [{ user_id: "a", endpoint: "e1" }, { user_id: "b", endpoint: "e1" }, { user_id: "z", endpoint: "e2" }];
    expect(aparelhosParaEnviar(i, ["a", "b"])).toEqual([i[0]]);
  });
});

describe("aviso de pedido agendado", () => {
  it("diz pra quando é", () => {
    const aviso = montarAviso({ id: "x", numero: 1010, valor_total: 20, origem: "proprio", origem_dados: { agendado_para: "2026-12-28T21:00:00Z" } }, "loja", "novo");
    expect(aviso.corpo).toContain("Agendado para 28/12");
  });
});
