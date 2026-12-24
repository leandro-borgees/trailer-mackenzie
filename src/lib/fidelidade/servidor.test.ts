import { describe, expect, it, vi } from "vitest";
import { aplicarCupom, devolverCupom } from "./servidor";

const banco = (data: unknown, error: { message: string } | null = null) => ({ rpc: vi.fn(async (nome: string) => (nome === "cupom_aplicar" ? { data, error } : { data: null, error: null })) });
const cupom = { id: "c", desconto: 25 };

describe("aplicarCupom", () => {
  it("segue quando o desconto é o visto", async () => {
    const b = banco("25.00");
    expect(await aplicarCupom(b as never, "p", cupom)).toEqual({ ok: true });
    expect(b.rpc).toHaveBeenCalledTimes(1);
  });
  it("devolve o valor real e solta tudo quando muda", async () => {
    const b = banco("10.00");
    expect(await aplicarCupom(b as never, "p", cupom)).toEqual({ ok: false, desconto: 10 });
    expect(b.rpc.mock.calls.map((c) => c[0])).toEqual(["cupom_aplicar", "cupom_soltar", "estoque_liberar_reserva"]);
  });
  it("erro no banco vira sem cupom", async () => {
    expect(await aplicarCupom(banco(null, { message: "x" }) as never, "p", cupom)).toEqual({ ok: false, desconto: 0 });
  });
});

describe("devolverCupom", () => {
  it("só quando a cobrança com certeza não aconteceu", () => {
    expect(devolverCupom({ ok: true, resultado: { tipo: "cartao", status: "recusado" } })).toBe(true);
    expect(devolverCupom({ ok: true, resultado: { tipo: "cartao", status: "em_analise" } })).toBe(false);
    expect(devolverCupom({ ok: true, resultado: { tipo: "pix" } })).toBe(false);
    expect(devolverCupom({ ok: false, incerta: false })).toBe(true);
    expect(devolverCupom({ ok: false, incerta: true })).toBe(false);
  });
});
