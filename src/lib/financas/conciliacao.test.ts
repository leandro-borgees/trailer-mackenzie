import { describe, expect, it } from "vitest";
import { somarAjustes } from "./resumo";
import { acharPedido, conciliar, indicadores, type Cobertura, type Lancamento, type PedidoConc } from "./conciliacao";

let n = 0;
const l = (p: Partial<Lancamento>): Lancamento => ({ id: `l${++n}`, origem: "ifood", tipo: "repasse", valorCentavos: 0, data: "2026-12-10", repasse: null, pedido: null, previstoPara: null, ...p });
const HOJE = "2026-12-17";
const cob: Cobertura[] = [{ origem: "ifood", ini: "2026-12-01", fim: "2026-12-16" }];

describe("repasses", () => {
  it("540 esperado e 510 recebido = R$ 30 a conferir, com sinal", () => {
    const [r] = conciliar([l({ tipo: "previsto", valorCentavos: 54000, repasse: "R1", previstoPara: "2026-12-10" }), l({ valorCentavos: 51000, repasse: "R1" })], [], cob, HOJE);
    expect(r.status).toBe("diferenca");
    expect(r.diferencaCentavos).toBe(-3000);
    expect(r.confirmadoCentavos).toBe(51000);
    expect(r.esperadoFonte).toBe("extrato");
    expect(r.semDistribuicao).toBe(true); // total agregado: sem inventar distribuição por pedido
    expect(indicadores([r])).toEqual({ esperado: 54000, confirmado: 51000, aReceber: 0, divergencia: 3000 });
  });
  it("igual = conciliado; no prazo = a receber; vencido só com extrato cobrindo", () => {
    const rs = conciliar(
      [
        l({ tipo: "previsto", valorCentavos: 1000, repasse: "A", previstoPara: "2026-12-10" }), l({ valorCentavos: 1000, repasse: "A" }),
        l({ tipo: "previsto", valorCentavos: 2000, repasse: "B", previstoPara: "2026-12-20" }),
        l({ tipo: "previsto", valorCentavos: 3000, repasse: "C", previstoPara: "2026-12-12" }),
        l({ tipo: "previsto", valorCentavos: 4000, repasse: "D", previstoPara: "2026-12-12", origem: "pagbank" }),
      ],
      [], cob, HOJE,
    );
    const st = Object.fromEntries(rs.map((r) => [r.chave, r.status]));
    expect(st).toEqual({ A: "conciliado", B: "a_receber", C: "vencido", D: "dados_insuficientes" });
  });
  it("lançamento sem repasse e sem pedido é sem vínculo; o valor original fica", () => {
    const [r] = conciliar([l({ valorCentavos: 777 })], [], cob, HOJE);
    expect(r.status).toBe("sem_vinculo");
    expect(r.confirmadoCentavos).toBe(777);
  });
  it("estorno posterior entra no confirmado com sinal e aparece na composição", () => {
    const [r] = conciliar([l({ tipo: "previsto", valorCentavos: 54000, repasse: "R", previstoPara: "2026-12-10" }), l({ valorCentavos: 54000, repasse: "R" }), l({ tipo: "estorno", valorCentavos: -1250, repasse: "R" })], [], cob, HOJE);
    expect(r.diferencaCentavos).toBe(-1250);
    expect(r.composicao).toEqual([{ rotulo: "Repasse recebido", centavos: 54000 }, { rotulo: "Estornos", centavos: -1250 }]);
  });
  it("taxa desconhecida não vira zero; taxa zero informada vale", () => {
    const peds: PedidoConc[] = [
      { id: "p1", canal: "proprio", gateway: "mercado_pago", valorCentavos: 5000, taxaCentavos: null, refs: ["aaaa1111"] },
      { id: "p2", canal: "proprio", gateway: "mercado_pago", valorCentavos: 3000, taxaCentavos: 0, refs: ["bbbb2222"] },
    ];
    const pend = conciliar([l({ origem: "mercado_pago", valorCentavos: 8000, repasse: "M", pedido: "aaaa1111" }), l({ origem: "mercado_pago", tipo: "repasse", valorCentavos: 0, repasse: "M", pedido: "bbbb2222" })], peds, [], HOJE)[0];
    expect(pend.esperadoCentavos).toBeNull();
    expect(pend.status).toBe("dados_insuficientes");
    expect(pend.faltando.join()).toMatch(/taxa/);
    const ok = conciliar([l({ origem: "mercado_pago", valorCentavos: 3000, repasse: "N", pedido: "bbbb2222" })], peds, [], HOJE)[0];
    expect(ok.esperadoCentavos).toBe(3000);
    expect(ok.status).toBe("conciliado");
    expect(ok.esperadoFonte).toBe("pedidos");
  });
  it("pedido aprovado sem lançamento nunca aparece como confirmado", () => {
    expect(conciliar([], [{ id: "p", canal: "ifood", gateway: null, valorCentavos: 1000, taxaCentavos: 0, refs: ["x"] }], cob, HOJE)).toEqual([]);
  });
  it("referência só vale no contexto da origem e se for única", () => {
    const peds: PedidoConc[] = [
      { id: "a", canal: "ifood", gateway: null, valorCentavos: 1, taxaCentavos: 0, refs: ["123"] },
      { id: "b", canal: "proprio", gateway: "pagbank", valorCentavos: 1, taxaCentavos: 0, refs: ["123"] },
      { id: "c", canal: "proprio", gateway: "pagbank", valorCentavos: 1, taxaCentavos: 0, refs: ["123"] },
    ];
    expect(acharPedido("123", "ifood", peds)?.id).toBe("a");
    expect(acharPedido("123", "pagbank", peds)).toBeNull();
    expect(acharPedido("123", "mercado_pago", peds)).toBeNull();
  });
});

describe("duas contas do iFood", () => {
  const pedido = (id: string, conta: string): PedidoConc => ({ id, canal: "ifood", gateway: null, valorCentavos: 1000, taxaCentavos: null, refs: [id, "1842"], refsCurtos: ["1842"], integracaoId: conta });
  const pedidos = [pedido("aaa", "c1"), pedido("bbb", "c2")];
  it("o extrato de uma conta só casa com o pedido dela", () => {
    expect(acharPedido("1842", "ifood", pedidos, "c2", true)?.id).toBe("bbb");
    expect(acharPedido("aaa", "ifood", pedidos, "c2", true)).toBeNull();
  });
  it("sem conta, código curto nunca basta; a referência completa sim", () => {
    expect(acharPedido("1842", "ifood", [pedidos[0]], null, true)).toBeNull();
    expect(acharPedido("aaa", "ifood", pedidos, null, true)?.id).toBe("aaa");
  });
});

describe("99Food", () => {
  const p: PedidoConc = { id: "uuid-99", canal: "99food", gateway: null, valorCentavos: 3000, taxaCentavos: null, refs: ["uuid-99", "5764607523034234881", "0007"], refsCurtos: ["0007"], integracaoId: "c99" };
  it("casa pelo número longo do pedido, só no canal da 99Food", () => {
    expect(acharPedido("5764607523034234881", "99food", [p])?.id).toBe("uuid-99");
    expect(acharPedido("5764607523034234881", "99food", [p], null, true)?.id).toBe("uuid-99"); // número longo não é código curto
    expect(acharPedido("5764607523034234881", "ifood", [p])).toBeNull();
  });
  it("ajuste entra na linha da 99Food", () => {
    const m = somarAjustes([{ id: "a1", origem: "99food", tipo: "ajuste", valorCentavos: -150, data: "2026-12-10" }], "2026-12-01", "2026-12-31");
    expect(m.get("99food|")).toEqual({ centavos: -150, linhas: 1 });
  });
});
