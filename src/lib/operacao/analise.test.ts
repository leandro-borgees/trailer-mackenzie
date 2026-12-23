import { describe, expect, it } from "vitest";
import { despesasPorCategoria, janela, segmento, sugestaoDeCompra, variacao, type ClienteBase, type Lancamento } from "./analise";

const agora = new Date("2026-12-23T15:00:00Z"); // 12h em São Paulo

describe("análise", () => {
  it("compara hoje só até a mesma hora de ontem", () => {
    const j = janela("hoje", agora);
    expect(j.ate - j.de).toBe(12 * 3_600_000);
    expect(j.de - j.antesDe).toBe(86_400_000);
    expect(j.ate - j.antesAte).toBe(86_400_000);
  });
  it("período custom inválido cai em hoje; válido conta os dias inteiros", () => {
    expect(janela("custom", agora, "x", "y").periodo).toBe("hoje");
    const j = janela("custom", agora, "2026-12-01", "2026-12-03");
    expect((j.ate - j.de) / 86_400_000).toBe(3);
    expect((j.de - j.antesDe) / 86_400_000).toBe(3);
  });
  it("não divide por zero", () => {
    expect(variacao(10, 0)).toBeNull();
    expect(variacao(15, 10)).toBe(0.5);
  });
  it("segmenta clientes", () => {
    const c = (pedidos: number, primeiro: string, ultimo: string) => ({ pedidos, primeiro, ultimo }) as ClienteBase;
    expect(segmento(c(1, "2026-12-20", "2026-12-20"), agora)).toBe("novos");
    expect(segmento(c(3, "2026-01-01", "2026-12-20"), agora)).toBe("recorrentes");
    expect(segmento(c(3, "2026-01-01", "2026-09-01"), agora)).toBe("esfriando");
    expect(segmento(c(1, "2026-09-01", "2026-09-01"), agora)).toBe("unicos");
  });
  it("sugere compra cobrindo prazo, folga e mínimo", () => {
    expect(sugestaoDeCompra(150, 40, 20, 3).quantidade).toBe(80);
    expect(sugestaoDeCompra(0, 10, null, null)).toEqual({ porDia: 0, quantidade: 0, diasRestantes: null });
  });
  it("DRE não conta compra de insumo como despesa", () => {
    const l = (categoria: string, valor: number, extra: Partial<Lancamento> = {}) => ({ tipo: "despesa", categoria, valor, vencimento: "2026-12-05", cancelado_em: null, ...extra }) as Lancamento;
    expect(despesasPorCategoria([l("Aluguel", 100), l("Insumos e mercadorias", 500), l("Aluguel", 9, { cancelado_em: "x" })], "2026-12")).toEqual([{ categoria: "Aluguel", valor: 100 }]);
  });
});
