import { describe, expect, it } from "vitest";
import { ErroIfood } from "./config";
import { aguardarLote, atualizarEmLote, montarLote, type IoLote, type MudancaLote } from "./lote-catalogo";

const m = (n: number, extra: Partial<MudancaLote> = {}): MudancaLote => ({ externalCode: `TRL-${n}`, ...extra });

describe("montarLote", () => {
  it("separa preço e status, em centavos exatos, e junta mudanças do mesmo item", () => {
    const l = montarLote([m(1, { preco: 10.005 }), m(2, { disponivel: false }), m(1, { disponivel: true })]);
    expect(l.precos).toEqual([{ externalCode: "TRL-1", price: { value: 10.01 }, resources: ["ITEM"] }]);
    expect(l.status).toEqual([
      { externalCode: "TRL-2", status: "UNAVAILABLE", resources: ["ITEM"] },
      { externalCode: "TRL-1", status: "AVAILABLE", resources: ["ITEM"] },
    ]);
  });
  it("sem repetir o mesmo código: a última mudança de cada campo vale", () => {
    const l = montarLote([m(1, { preco: 5 }), m(1, { preco: 7 })]);
    expect(l.precos).toHaveLength(1);
    expect(l.precos[0].price.value).toBe(7);
  });
  it("canal vira catalogContext e itens de canais diferentes não se misturam", () => {
    const l = montarLote([m(1, { preco: 5 }), m(1, { preco: 6, contexto: "WHITELABEL" })]);
    expect(l.precos).toHaveLength(2);
    expect(l.precos[1]).toMatchObject({ catalogContext: "WHITELABEL" });
  });
  it("recusa preço inválido", () => {
    expect(() => montarLote([m(1, { preco: 0 })])).toThrow(/maior que zero/);
  });
});

function io(estados: string[]): IoLote & { enviados: { rota: string; qtd: number }[]; esperas: number[]; consultas: number } {
  const o = {
    enviados: [] as { rota: string; qtd: number }[],
    esperas: [] as number[],
    consultas: 0,
    esperar: async (ms: number) => void o.esperas.push(ms),
    async enviar(rota: "price" | "status", corpo: unknown[]) {
      o.enviados.push({ rota, qtd: corpo.length });
      return { batchId: `${rota}-${o.enviados.length}` };
    },
    async consultar() {
      const estado = estados[Math.min(o.consultas++, estados.length - 1)];
      return { batchStatus: estado, results: [{ resourceId: "a", result: "SUCCESS" }, { resourceId: "b", result: "FAILURE" }] };
    },
  };
  return o;
}

describe("aguardarLote", () => {
  it("consulta até COMPLETED, com espera crescente e limitada", async () => {
    const t = io(["PROCESSING", "PROCESSING", "PROCESSING", "PROCESSING", "PROCESSING", "COMPLETED"]);
    const r = await aguardarLote(t, "b1");
    expect(r.ok).toBe(1);
    expect(r.falhas).toBe(1);
    expect(t.consultas).toBe(6);
    expect(t.esperas).toEqual([300, 600, 1200, 2000, 2000]);
  });
  it("desiste depois do limite de tempo", async () => {
    const t = io(["PROCESSING"]);
    await expect(aguardarLote(t, "b1", { limiteMs: 5000 })).rejects.toThrow(/demorou/);
  });
});

describe("atualizarEmLote", () => {
  it("150 itens: 1 chamada de preço, nenhuma repetida, e conta sucessos", async () => {
    const t = io(["COMPLETED"]);
    const muds = Array.from({ length: 150 }, (_, i) => m(i, { preco: 10 + i }));
    const r = await atualizarEmLote(t, muds);
    expect(t.enviados).toEqual([{ rota: "price", qtd: 150 }]);
    expect(r.lotes).toHaveLength(1);
  });
  it("lista grande é dividida em blocos de 500", async () => {
    const t = io(["COMPLETED"]);
    await atualizarEmLote(t, Array.from({ length: 1200 }, (_, i) => m(i, { preco: 5 })));
    expect(t.enviados.map((e) => e.qtd)).toEqual([500, 500, 200]);
  });
  it("preço e status no mesmo pedido geram dois lotes", async () => {
    const t = io(["COMPLETED"]);
    await atualizarEmLote(t, [m(1, { preco: 5, disponivel: false })]);
    expect(t.enviados.map((e) => e.rota)).toEqual(["price", "status"]);
  });
  it("erro 4xx do iFood sobe sem repetir", async () => {
    const t = io(["COMPLETED"]);
    t.enviar = async () => { throw new ErroIfood("x", 502, 400); };
    await expect(atualizarEmLote(t, [m(1, { preco: 5 })])).rejects.toMatchObject({ statusOrigem: 400 });
  });
});

describe("volume (critério do iFood: 100+ itens em até 10 s, sem chamada repetida nem consulta demais)", () => {
  it("150 itens com preço e status, esperas reais: < 10 s, 1 envio por tipo e consultas contadas", async () => {
    const enviados: string[] = [];
    let consultas = 0;
    const t = {
      async enviar(rota: "price" | "status", corpo: unknown[]) {
        await new Promise((r) => setTimeout(r, 40)); // latência simulada
        enviados.push(`${rota}:${corpo.length}:${JSON.stringify(corpo).length}`);
        return { batchId: `b-${rota}` };
      },
      async consultar() {
        await new Promise((r) => setTimeout(r, 40));
        consultas++;
        // o iFood termina o lote na 3ª consulta (~1 s de espera acumulada)
        return { batchStatus: consultas % 3 === 0 ? "COMPLETED" : "PROCESSING", results: Array.from({ length: 150 }, () => ({ result: "SUCCESS" })) };
      },
    };
    const muds = Array.from({ length: 150 }, (_, i) => ({ externalCode: `TRL-${i}`, preco: 10 + i, disponivel: i % 2 === 0 }));
    const inicio = Date.now();
    const r = await atualizarEmLote(t, muds);
    const duracao = Date.now() - inicio;
    expect(duracao).toBeLessThan(10_000);
    expect(enviados).toEqual([expect.stringMatching(/^price:150:/), expect.stringMatching(/^status:150:/)]);
    expect(new Set(enviados).size).toBe(enviados.length); // nenhum envio repetido
    expect(consultas).toBe(6); // 3 por lote, sem consulta a mais
    expect(r.lotes.map((l) => l.ok)).toEqual([150, 150]);
  });
});
