import { describe, expect, it } from "vitest";
import { resumoDoDia } from "./resumo-dia";
import type { PedidoAdmin } from "../types";

const agora = Date.parse("2026-12-23T18:00:00Z"); // 15h em Brasília
const p = (criado: string, valor: number, extra: Partial<PedidoAdmin> = {}) =>
  ({ criado_em: criado, valor_total: valor, status: "retirado", origem: "proprio", itens: [], ...extra }) as PedidoAdmin;

describe("resumoDoDia", () => {
  const r = resumoDoDia(
    [
      p("2026-12-23T15:00:00Z", 30, { pronto_em: "2026-12-23T15:20:00Z" }),
      p("2026-12-23T16:00:00Z", 50, { origem: "ifood" }),
      p("2026-12-23T16:30:00Z", 99, { status: "cancelado" }),
      p("2026-12-22T15:00:00Z", 40),
      p("2026-12-22T23:00:00Z", 70), // ontem depois desta hora: fora da comparação
    ],
    agora,
  );
  it("conta só pagos de hoje e compara com ontem até a mesma hora", () => {
    expect(r.hoje).toEqual({ faturamento: 80, pedidos: 2, ticket: 40, preparo: 20 });
    expect(r.ontem).toEqual({ faturamento: 40, pedidos: 1, ticket: 40, preparo: null });
  });
  it("hora futura fica sem ponto hoje, e canais vêm do maior pro menor", () => {
    expect(r.porHora.find((h) => h.hora === "20h")).toEqual({ hora: "20h", hoje: null, ontem: 70 });
    expect(r.canais).toEqual([{ origem: "ifood", total: 50, pedidos: 1 }, { origem: "proprio", total: 30, pedidos: 1 }]);
  });
});
