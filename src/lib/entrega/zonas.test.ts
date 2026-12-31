import { describe, expect, it } from "vitest";
import { celulaDoPonto, chaveCelula, normalizarZonas, validarZonas, zonaDoPonto, type ZonaEntrega } from "./zonas";

const ORIGEM = { lat: -23.55, lng: -46.63 };

describe("celulaDoPonto", () => {
  it("a própria origem cai na célula 0,0", () => {
    expect(celulaDoPonto(ORIGEM.lat, ORIGEM.lng, ORIGEM.lat, ORIGEM.lng)).toEqual([0, 0]);
  });
  it("pontos perto ficam na mesma célula; pontos longe, em células diferentes", () => {
    const perto = celulaDoPonto(ORIGEM.lat, ORIGEM.lng, ORIGEM.lat + 0.0001, ORIGEM.lng + 0.0001);
    const longe = celulaDoPonto(ORIGEM.lat, ORIGEM.lng, ORIGEM.lat + 0.02, ORIGEM.lng + 0.02);
    expect(perto).toEqual([0, 0]);
    expect(longe).not.toEqual([0, 0]);
  });
});

describe("normalizarZonas", () => {
  it("mantém zona válida e arredonda taxa", () => {
    const zonas = normalizarZonas([{ nome: "Centro", celulas: ["0,0", "0,1"], taxa: 5.999 }]);
    expect(zonas).toHaveLength(1);
    expect(zonas[0].taxa).toBe(6);
    expect(zonas[0].ativa).toBe(true);
  });
  it("descarta zona sem nome, sem célula ou taxa inválida", () => {
    expect(normalizarZonas([{ nome: "", celulas: ["0,0"], taxa: 5 }])).toHaveLength(0);
    expect(normalizarZonas([{ nome: "X", celulas: [], taxa: 5 }])).toHaveLength(0);
    expect(normalizarZonas([{ nome: "X", celulas: ["0,0"], taxa: -1 }])).toHaveLength(0);
  });
  it("ignora lixo e célula em formato inválido", () => {
    expect(normalizarZonas("lixo")).toEqual([]);
    expect(normalizarZonas(null)).toEqual([]);
    expect(normalizarZonas([{ nome: "X", celulas: ["abc", 5, "1,2"], taxa: 5 }])[0].celulas).toEqual(["1,2"]);
  });
  it("não duplica célula repetida", () => {
    expect(normalizarZonas([{ nome: "X", celulas: ["1,1", "1,1"], taxa: 5 }])[0].celulas).toEqual(["1,1"]);
  });
  it("mantém pedido_minimo e tempo_estimado_min quando válidos", () => {
    const zonas = normalizarZonas([{ nome: "Centro", celulas: ["0,0"], taxa: 5, pedido_minimo: 30, tempo_estimado_min: 45 }]);
    expect(zonas[0].pedido_minimo).toBe(30);
    expect(zonas[0].tempo_estimado_min).toBe(45);
  });
});

describe("validarZonas", () => {
  const base: ZonaEntrega = { nome: "Centro", celulas: ["0,0"], taxa: 5 };
  it("aceita lista válida", () => {
    expect(validarZonas([base])).toBeNull();
  });
  it("recusa nome vazio, sem célula, taxa negativa e nomes repetidos", () => {
    expect(validarZonas([{ ...base, nome: "" }])).toMatch(/nome/);
    expect(validarZonas([{ ...base, celulas: [] }])).toMatch(/Pinte/);
    expect(validarZonas([{ ...base, taxa: -1 }])).toMatch(/taxa/);
    expect(validarZonas([base, { ...base, nome: "centro" }])).toMatch(/duas áreas/);
  });
  it("recusa célula em comum entre duas zonas", () => {
    expect(validarZonas([base, { nome: "Outra", celulas: ["0,0"], taxa: 8 }])).toMatch(/célula em comum/);
  });
});

describe("zonaDoPonto", () => {
  const a: ZonaEntrega = { nome: "A", celulas: [chaveCelula(0, 0), chaveCelula(0, 1)], taxa: 5 };
  const b: ZonaEntrega = { nome: "B", celulas: [chaveCelula(3, 3)], taxa: 8 };

  it("acha a zona cuja célula contém o ponto", () => {
    expect(zonaDoPonto([a, b], ORIGEM, ORIGEM.lat, ORIGEM.lng)?.nome).toBe("A");
  });
  it("sem zona cobrindo o ponto, devolve null", () => {
    expect(zonaDoPonto([a, b], ORIGEM, ORIGEM.lat + 1, ORIGEM.lng + 1)).toBeNull();
  });
  it("respeita a ordem: a primeira zona com a célula vale", () => {
    const mesmaCelula: ZonaEntrega = { nome: "C", celulas: [chaveCelula(0, 0)], taxa: 9 };
    expect(zonaDoPonto([a, mesmaCelula], ORIGEM, ORIGEM.lat, ORIGEM.lng)?.nome).toBe("A");
    expect(zonaDoPonto([mesmaCelula, a], ORIGEM, ORIGEM.lat, ORIGEM.lng)?.nome).toBe("C");
  });
  it("zona desativada não conta", () => {
    expect(zonaDoPonto([{ ...a, ativa: false }], ORIGEM, ORIGEM.lat, ORIGEM.lng)).toBeNull();
  });
  it("sem origem ou sem coordenada devolve null", () => {
    expect(zonaDoPonto([a], null, ORIGEM.lat, ORIGEM.lng)).toBeNull();
    expect(zonaDoPonto([a], ORIGEM, null, null)).toBeNull();
  });
});
