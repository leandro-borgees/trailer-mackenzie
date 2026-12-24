import { expect, it } from "vitest";
import { montarRelatorio } from "@/lib/relatorios";

it("o cupom entra no desconto dado", () => {
  const r = montarRelatorio([{ id: "1", valor_total: 25, cupom_desconto: 25, criado_em: "2026-12-23T12:00:00Z", origem: "proprio", pagamento_metodo: "pix", cliente_id: "c", itens: [] } as never]);
  expect(r.descontoDado).toBe(25);
});
