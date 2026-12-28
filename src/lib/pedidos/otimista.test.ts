import { describe, expect, it } from "vitest";
import { podeAdiantar } from "./otimista";

const site = { origem: "proprio", recebimento_pendente: false } as const;

describe("podeAdiantar", () => {
  it("só aceitar e marcar pronto", () => {
    expect(podeAdiantar(site, "em_preparo")).toBe(true);
    expect(podeAdiantar(site, "finalizado")).toBe(true);
    expect(podeAdiantar(site, "retirado")).toBe(false);
    expect(podeAdiantar(site, "cancelado")).toBe(false);
  });
  it("canal de fora e pedido a receber esperam a resposta", () => {
    expect(podeAdiantar({ ...site, origem: "ifood" }, "finalizado")).toBe(false);
    expect(podeAdiantar({ ...site, origem: "99food" }, "finalizado")).toBe(false);
    expect(podeAdiantar({ ...site, recebimento_pendente: true }, "finalizado")).toBe(false);
  });
});
