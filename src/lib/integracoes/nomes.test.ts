import { describe, expect, it } from "vitest";
import {
  NOME_CONTA_NAO_IDENTIFICADA,
  opcoesFiltroConta,
  pedidoPassaNoFiltroConta,
  rotuloDaOrigem,
  textoDoRotulo,
  type ContaParaNome,
} from "./nomes";

const conta = (id: string, provedor: ContaParaNome["provedor"], nome: string, ativa = true): ContaParaNome => ({
  id,
  provedor,
  nome_curto: nome,
  merchant_nome: `Loja ${nome}`,
  ativa,
});

const tres = [conta("i1", "ifood", "Burgers"), conta("i2", "ifood", "Combos"), conta("i3", "ifood", "Madrugada"), conta("n1", "99food", "Centro")];

describe("rotuloDaOrigem", () => {
  it("3 iFood + 1 99Food: iFood leva o nome, 99Food só o canal", () => {
    expect(textoDoRotulo(rotuloDaOrigem({ origem: "ifood", integracao_id: "i1" }, tres)!)).toBe("iFood · Burgers");
    expect(textoDoRotulo(rotuloDaOrigem({ origem: "ifood", integracao_id: "i3" }, tres)!)).toBe("iFood · Madrugada");
    expect(textoDoRotulo(rotuloDaOrigem({ origem: "99food", integracao_id: "n1" }, tres)!)).toBe("99Food");
  });

  it("uma conta só: só o selo do canal", () => {
    expect(textoDoRotulo(rotuloDaOrigem({ origem: "ifood", integracao_id: "i1" }, [conta("i1", "ifood", "Burgers")])!)).toBe("iFood");
  });

  it("a contagem não depende de filtro: o nome fica mesmo vendo só uma conta", () => {
    // o chamador sempre passa TODAS as contas da loja; o filtro age só sobre os pedidos
    const r = rotuloDaOrigem({ origem: "ifood", integracao_id: "i1" }, tres);
    expect(r?.conta).toBe("Burgers");
  });

  it("conta desfeita não conta como ativa: com 1 ativa + 1 desfeita some o nome, exceto no pedido da desfeita", () => {
    const contas = [conta("i1", "ifood", "Burgers"), conta("i2", "ifood", "Combos", false)];
    expect(textoDoRotulo(rotuloDaOrigem({ origem: "ifood", integracao_id: "i1" }, contas)!)).toBe("iFood");
    expect(textoDoRotulo(rotuloDaOrigem({ origem: "ifood", integracao_id: "i2" }, contas)!)).toBe("iFood · Combos");
  });

  it("pedido antigo sem ligação, canal com 2+ contas: conta não identificada", () => {
    expect(rotuloDaOrigem({ origem: "ifood", integracao_id: null }, tres)?.conta).toBe(NOME_CONTA_NAO_IDENTIFICADA);
  });

  it("pedido antigo sem ligação, canal com 1 conta: só o canal", () => {
    expect(textoDoRotulo(rotuloDaOrigem({ origem: "99food", integracao_id: null }, tres)!)).toBe("99Food");
  });

  it("usa o nome gravado no pedido quando a conta sumiu da lista", () => {
    expect(rotuloDaOrigem({ origem: "ifood", integracao_id: "x", origem_nome: "Antiga" }, tres)?.conta).toBe("Antiga");
  });

  it("sem apelido usa o nome da loja no marketplace", () => {
    const c: ContaParaNome = { id: "a", provedor: "ifood", nome_curto: null, merchant_nome: "Pizza Boa", ativa: true };
    expect(rotuloDaOrigem({ origem: "ifood", integracao_id: "a" }, [c, conta("b", "ifood", "Outra")])?.conta).toBe("Pizza Boa");
  });

  it("pedido do próprio site não tem selo de canal", () => {
    expect(rotuloDaOrigem({ origem: "proprio" }, tres)).toBeNull();
  });
});

describe("filtro de contas", () => {
  it("agrupa por canal: canal com 1 conta é uma opção, canal com várias lista cada uma", () => {
    const o = opcoesFiltroConta(tres);
    expect(o.map((x) => x.rotulo)).toEqual(["Todas as contas", "iFood · Burgers", "iFood · Combos", "iFood · Madrugada", "99Food"]);
    expect(o.find((x) => x.rotulo === "99Food")?.valor).toBe("n1");
  });

  it("filtra pelo id, nunca pelo texto, e preserva pedido sem ligação só em 'Todas'", () => {
    expect(pedidoPassaNoFiltroConta({ integracao_id: "i2" }, "i2")).toBe(true);
    expect(pedidoPassaNoFiltroConta({ integracao_id: "i1" }, "i2")).toBe(false);
    expect(pedidoPassaNoFiltroConta({ integracao_id: null }, "i2")).toBe(false);
    expect(pedidoPassaNoFiltroConta({ integracao_id: null }, "")).toBe(true);
  });

  it("conta desfeita só entra com pedido no período", () => {
    const contas = [conta("i1", "ifood", "A"), conta("i2", "ifood", "B", false)];
    expect(opcoesFiltroConta(contas).map((x) => x.valor)).toEqual(["", "i1"]);
    expect(opcoesFiltroConta(contas, new Set(["i2"])).map((x) => x.rotulo)).toEqual(["Todas as contas", "iFood · A", "iFood · B (desconectada)"]);
  });
});
