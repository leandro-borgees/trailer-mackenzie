import { describe, expect, it } from "vitest";
import { avisoDoCanal, estadoRastreio, linhaDoTempo, modalidade, situacaoPronto, temSaidaDaLoja } from "./expedicao";
import { aguardandoColeta, etapaDoPedido } from "./quadro";

type P = Parameters<typeof etapaDoPedido>[0];
const base = { status: "finalizado", tipo_entrega: "retirada", origem: "proprio", origem_dados: null, entrega_status: null } as P;
const retirada = base;
const propria = { ...base, tipo_entrega: "entrega", entrega_status: "aguardando_despacho" } as P;
const ifood = { ...base, origem: "ifood", origem_dados: { tipo: "entrega" } } as P;
const ifoodLoja = { ...base, origem: "ifood", origem_dados: { tipo: "entrega", entregue_por: "MERCHANT" } } as P;
const nove = { ...base, origem: "99food", origem_dados: { tipo: "entrega", entregue_por: "99FOOD" } } as P;
const noveLoja = { ...base, origem: "99food", origem_dados: { tipo: "entrega", entregue_por: "MERCHANT" } } as P;

describe("modalidade", () => {
  it.each([
    [retirada, "retirada"], [propria, "propria"], [ifood, "marketplace"], [ifoodLoja, "propria"], [nove, "marketplace"], [noveLoja, "propria"],
  ])("%o -> %s", (p, m) => expect(modalidade(p)).toBe(m));
  it("99Food com entrega da loja não tem etapa de saída", () => {
    expect(temSaidaDaLoja(noveLoja)).toBe(false);
    expect(temSaidaDaLoja(ifoodLoja)).toBe(true);
    expect(temSaidaDaLoja(propria)).toBe(true);
  });
});

describe("etapa", () => {
  it("entregador definido não tira de Prontos", () => {
    const p = { ...propria, entrega_dados: { responsavel: "João" } };
    expect(etapaDoPedido(p)).toBe("pronto");
    expect(aguardandoColeta(p)).toBe(true);
  });
  it("saída registrada move para Em entrega", () => {
    const p = { ...propria, entrega_status: "a_caminho" } as P;
    expect(etapaDoPedido(p)).toBe("entrega");
    expect(aguardandoColeta(p)).toBe(false);
  });
  it("saída confirmada pelo iFood move a entrega do marketplace", () => {
    expect(etapaDoPedido(ifood)).toBe("pronto");
    const p = { ...ifood, saiu_em: "2026-12-17T19:00:00Z" };
    expect(etapaDoPedido(p)).toBe("entrega");
    expect(aguardandoColeta(p)).toBe(false);
  });
  it("retirada ignora saiu_em", () => {
    expect(etapaDoPedido({ ...retirada, saiu_em: "2026-12-17T19:00:00Z" })).toBe("pronto");
  });
  it("concluído sai do quadro mesmo tendo saído", () => {
    expect(etapaDoPedido({ ...ifood, status: "retirado", saiu_em: "2026-12-17T19:00:00Z" } as P)).toBeNull();
  });
});

describe("situação em Prontos", () => {
  it("por modalidade e dado disponível", () => {
    expect(situacaoPronto(retirada)).toBe("Aguardando cliente");
    expect(situacaoPronto(propria)).toBe("Sem entregador");
    expect(situacaoPronto({ ...propria, entrega_dados: { responsavel: "  " } })).toBe("Sem entregador");
    expect(situacaoPronto({ ...propria, entrega_dados: { responsavel: "João" } })).toBe("Aguardando coleta");
    expect(situacaoPronto(ifood)).toBe("Aguardando entregador do iFood");
    expect(situacaoPronto(nove)).toBe("Aguardando entregador do 99Food");
  });
  it("avisa quando a ação é do parceiro", () => {
    expect(avisoDoCanal(propria)).toBeNull();
    expect(avisoDoCanal(ifood)).toMatch(/Gestor de Pedidos/);
    expect(avisoDoCanal(nove)).toMatch(/não avisa a coleta/);
    expect(avisoDoCanal(noveLoja)).toMatch(/não tem etapa de saída/);
  });
});

describe("linha do tempo", () => {
  it("retirada não tem saída", () => {
    expect(linhaDoTempo(retirada).map((e) => e.id)).toEqual(["pronto", "espera", "conclusao"]);
  });
  it("pedido antigo não inventa horário", () => {
    expect(linhaDoTempo({ ...propria, status: "retirado", entrega_status: "entregue" } as P).every((e) => e.quando === null)).toBe(true);
  });
  it("na rua: pronto e saída com horário, conclusão pendente", () => {
    const l = linhaDoTempo({ ...propria, entrega_status: "a_caminho", pronto_em: "a", saiu_em: "b" } as P);
    expect(l.map((e) => [e.id, e.quando, e.feito])).toEqual([["pronto", "a", true], ["espera", null, true], ["saida", "b", true], ["conclusao", null, false]]);
  });
});

describe("estado do rastreio", () => {
  const agora = Date.parse("2026-12-17T19:00:00Z");
  it("distingue ausente, atual e antiga", () => {
    expect(estadoRastreio(null, agora).tipo).toBe("aguardando");
    expect(estadoRastreio("2026-12-17T18:58:30Z", agora).tipo).toBe("atualizado");
    expect(estadoRastreio("2026-12-17T18:58:29Z", agora).tipo).toBe("antigo");
  });
});
