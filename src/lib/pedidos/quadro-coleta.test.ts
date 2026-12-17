import { describe, expect, it } from "vitest";
import { aguardandoColeta } from "./quadro";
import type { PedidoAdmin } from "@/lib/types";

const p = (x: Partial<PedidoAdmin>) => ({ status: "finalizado", tipo_entrega: "retirada", origem: "proprio", ...x }) as PedidoAdmin;

describe("aguardandoColeta", () => {
  it.each([
    ["retirada do cliente no site", p({}), false],
    ["entrega própria pronta", p({ tipo_entrega: "entrega", entrega_status: "aguardando_despacho" }), true],
    ["entrega própria já na rua", p({ tipo_entrega: "entrega", entrega_status: "a_caminho" }), false],
    ["entrega ainda em preparo", p({ tipo_entrega: "entrega", status: "em_preparo" }), false],
    ["entrega concluída", p({ tipo_entrega: "entrega", status: "retirado" }), false],
    ["iFood com entregador do iFood", p({ origem: "ifood", origem_dados: { tipo: "entrega", entregue_por: "IFOOD" } }), true],
    ["iFood com entrega da loja", p({ origem: "ifood", origem_dados: { tipo: "entrega", entregue_por: "MERCHANT" } }), true],
    ["iFood da loja já na rua", p({ origem: "ifood", origem_dados: { tipo: "entrega", entregue_por: "MERCHANT" }, entrega_status: "a_caminho" }), false],
    ["99Food com entregador deles", p({ origem: "99food", origem_dados: { tipo: "entrega", entregue_por: "99FOOD" } }), true],
    ["iFood retirada", p({ origem: "ifood", origem_dados: { tipo: "retirada" } }), false],
  ])("%s", (_nome, pedido, esperado) => expect(aguardandoColeta(pedido)).toBe(esperado));
});
