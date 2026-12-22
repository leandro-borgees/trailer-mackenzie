import { describe, expect, it } from "vitest";
import { ErroIfood } from "./config";
import { repetirSeTemporario } from "./repetir";

const erro = (status: number, esperaSegundos?: number) => new ErroIfood(`erro ${status}`, 502, status, { esperaSegundos });

function simular(respostas: (Error | string)[]) {
  let chamadas = 0;
  const esperas: number[] = [];
  const acao = async () => {
    const r = respostas[Math.min(chamadas, respostas.length - 1)];
    chamadas++;
    if (r instanceof Error) throw r;
    return r;
  };
  return { acao, esperas, chamadas: () => chamadas, opcoes: { jitter: 0, esperar: async (ms: number) => void esperas.push(ms) } };
}

describe("repetirSeTemporario", () => {
  it("repete 5xx e devolve o sucesso", async () => {
    const s = simular([erro(500), erro(503), "ok"]);
    await expect(repetirSeTemporario(s.acao, s.opcoes)).resolves.toBe("ok");
    expect(s.chamadas()).toBe(3);
  });

  it("não repete 4xx", async () => {
    for (const status of [400, 404, 409]) {
      const s = simular([erro(status), "ok"]);
      await expect(repetirSeTemporario(s.acao, s.opcoes)).rejects.toMatchObject({ statusOrigem: status });
      expect(s.chamadas()).toBe(1);
    }
  });

  it("desiste depois de 3 tentativas em 5xx", async () => {
    const s = simular([erro(500)]);
    await expect(repetirSeTemporario(s.acao, s.opcoes)).rejects.toBeInstanceOf(ErroIfood);
    expect(s.chamadas()).toBe(3);
  });

  it("repete falha de rede e timeout", async () => {
    const s = simular([new TypeError("fetch failed"), new DOMException("tempo", "TimeoutError"), "ok"]);
    await expect(repetirSeTemporario(s.acao, s.opcoes)).resolves.toBe("ok");
    expect(s.chamadas()).toBe(3);
  });

  it("429 respeita o Retry-After curto e não espera um longo", async () => {
    const curto = simular([erro(429, 2), "ok"]);
    await expect(repetirSeTemporario(curto.acao, curto.opcoes)).resolves.toBe("ok");
    expect(curto.esperas).toEqual([2000]);
    const longo = simular([erro(429, 60), "ok"]);
    await expect(repetirSeTemporario(longo.acao, longo.opcoes)).rejects.toMatchObject({ statusOrigem: 429 });
    expect(longo.chamadas()).toBe(1);
  });

  it("a espera cresce a cada tentativa (backoff)", async () => {
    const s = simular([erro(500), erro(500), "ok"]);
    await repetirSeTemporario(s.acao, { ...s.opcoes, baseMs: 100 });
    expect(s.esperas).toEqual([100, 200]);
  });
});

describe("repetirSeTemporario: jitter", () => {
  it("soma até 20% à espera, nunca menos que a base", async () => {
    const esperas: number[] = [];
    let n = 0;
    await repetirSeTemporario(async () => { if (++n < 3) throw new ErroIfood("x", 502, 500); return 1; }, { baseMs: 1000, esperar: async (ms) => void esperas.push(ms) });
    expect(esperas[0]).toBeGreaterThanOrEqual(1000);
    expect(esperas[0]).toBeLessThanOrEqual(1200);
    expect(esperas[1]).toBeGreaterThanOrEqual(2000);
    expect(esperas[1]).toBeLessThanOrEqual(2400);
  });
});
