import { describe, expect, it } from "vitest";
import { entregasAtivas } from "./central";
import type { PedidoAdmin } from "@/lib/types";

const agora = Date.parse("2026-12-23T15:00:00Z");
const p = (id: string, x: Partial<PedidoAdmin>) =>
  ({ id, status: "finalizado", tipo_entrega: "entrega", origem: "proprio", criado_em: "2026-12-23T14:00:00Z", entrega_status: "aguardando_despacho", ...x }) as PedidoAdmin;

describe("entregasAtivas", () => {
  it("ordena atrasada, coleta e rota; ignora retirada, concluída e preparo no prazo", () => {
    const r = entregasAtivas(
      [
        p("rota", { entrega_status: "a_caminho", pronto_estimado_em: "2026-12-23T15:10:00Z" }),
        p("coleta", { pronto_estimado_em: "2026-12-23T15:05:00Z" }),
        p("tarde", { status: "em_preparo", pronto_estimado_em: "2026-12-23T14:50:00Z" }),
        p("noprazo", { status: "em_preparo", pronto_estimado_em: "2026-12-23T15:30:00Z" }),
        p("retirada", { tipo_entrega: "retirada" }),
        p("fim", { status: "retirado", entrega_status: "entregue" }),
      ],
      agora,
    );
    expect(r.map((e) => e.pedido.id)).toEqual(["tarde", "coleta", "rota"]);
    expect(r[0].atrasadaMin).toBe(10);
  });
});
