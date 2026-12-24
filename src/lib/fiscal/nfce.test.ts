import { describe, expect, it } from "vitest";
import { montarPayloadNfce, type EntradaNfce } from "./nfce";

const padrao = { cfop: "5102", origem: "0", situacaoTributaria: "102", unidade: "UN" };
const produto = { id: "p1", ncm: "21069090", cfop: null, origem: null, situacaoTributaria: null, unidade: null };
const base = (extra: Partial<EntradaNfce> = {}): EntradaNfce => ({
  cnpjEmitente: "00000000000191",
  agora: new Date("2026-12-24T12:00:00Z"),
  padrao,
  itens: [
    { nome: "Lanche, Grande, Bacon", quantidade: 3, precoUnitario: 10.1, produto },
    { nome: "Suco", quantidade: 1, precoUnitario: 5, produto },
  ],
  pagamentos: [{ forma: "dinheiro", valor: 35.3 }],
  total: 35.3,
  ...extra,
});
const montar = (e: EntradaNfce) => {
  const r = montarPayloadNfce(e);
  if (!r.ok) throw new Error(r.erros.join(" "));
  return r.payload as { items: Record<string, number | string>[]; formas_pagamento: { forma_pagamento: string; valor_pagamento: number }[]; presenca_comprador: string; cpf_destinatario?: string };
};
/** soma da nota = itens - descontos + fretes */
const soma = (p: ReturnType<typeof montar>) =>
  p.items.reduce((a, i) => a + Math.round(100 * (Number(i.valor_bruto) - Number(i.valor_desconto ?? 0) + Number(i.valor_frete ?? 0))), 0) / 100;

describe("montarPayloadNfce", () => {
  it("venda simples", () => {
    const p = montar(base());
    expect(soma(p)).toBe(35.3);
    expect(p.presenca_comprador).toBe("1");
    expect(p.items[0].valor_desconto).toBeUndefined();
  });
  it("entrega com cupom fecha com o total", () => {
    const p = montar(base({ frete: 7, total: 17.3, pagamentos: [{ forma: "pix", valor: 17.3 }] }));
    expect(soma(p)).toBe(17.3);
    expect(p.presenca_comprador).toBe("4");
    expect(p.formas_pagamento[0].forma_pagamento).toBe("99");
  });
  it("pagamento dividido com fiado e CPF", () => {
    const p = montar(base({ pagamentos: [{ forma: "credito", valor: 20 }, { forma: "fiado", valor: 15.3 }], documentoConsumidor: "123.456.789-09" }));
    expect(p.formas_pagamento.map((f) => f.forma_pagamento)).toEqual(["03", "05"]);
    expect(p.cpf_destinatario).toBe("12345678909");
  });
  it("nunca inventa imposto nem aceita total que não fecha", () => {
    const semNcm = montarPayloadNfce(base({ itens: [{ nome: "Suco", quantidade: 1, precoUnitario: 35.3, produto: { ...produto, ncm: null } }] }));
    expect(!semNcm.ok && semNcm.erros[0]).toMatch(/Suco: falta NCM/);
    expect(montarPayloadNfce(base({ total: 50, pagamentos: [{ forma: "dinheiro", valor: 50 }] })).ok).toBe(false);
    expect(montarPayloadNfce(base({ pagamentos: [{ forma: "dinheiro", valor: 10 }] })).ok).toBe(false);
    expect(montarPayloadNfce(base({ pagamentos: [] })).ok).toBe(false);
  });
});
