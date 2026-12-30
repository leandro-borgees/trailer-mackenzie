import { describe, expect, it } from "vitest";
import { normalizarZonas, pontoEmPoligono, validarZonas, zonaDoPonto, type ZonaEntrega } from "./zonas";

// quadrado 0..10 em lat e lng
const quadrado: [number, number][] = [
  [0, 0],
  [0, 10],
  [10, 10],
  [10, 0],
];

describe("pontoEmPoligono", () => {
  it("acha ponto dentro do quadrado", () => {
    expect(pontoEmPoligono(quadrado, 5, 5)).toBe(true);
  });
  it("recusa ponto fora do quadrado", () => {
    expect(pontoEmPoligono(quadrado, 20, 20)).toBe(false);
    expect(pontoEmPoligono(quadrado, -1, 5)).toBe(false);
  });
});

describe("normalizarZonas", () => {
  it("mantém zona válida e arredonda taxa", () => {
    const zonas = normalizarZonas([{ nome: "Centro", pontos: quadrado, taxa: 5.999 }]);
    expect(zonas).toHaveLength(1);
    expect(zonas[0].taxa).toBe(6);
    expect(zonas[0].ativa).toBe(true);
  });
  it("descarta zona sem nome, com menos de 3 pontos ou taxa inválida", () => {
    expect(normalizarZonas([{ nome: "", pontos: quadrado, taxa: 5 }])).toHaveLength(0);
    expect(normalizarZonas([{ nome: "X", pontos: [[0, 0], [1, 1]], taxa: 5 }])).toHaveLength(0);
    expect(normalizarZonas([{ nome: "X", pontos: quadrado, taxa: -1 }])).toHaveLength(0);
  });
  it("ignora lixo", () => {
    expect(normalizarZonas("lixo")).toEqual([]);
    expect(normalizarZonas(null)).toEqual([]);
    expect(normalizarZonas([{ pontos: [["a", "b"]] }])).toEqual([]);
  });
  it("mantém pedido_minimo e tempo_estimado_min quando válidos", () => {
    const zonas = normalizarZonas([{ nome: "Centro", pontos: quadrado, taxa: 5, pedido_minimo: 30, tempo_estimado_min: 45 }]);
    expect(zonas[0].pedido_minimo).toBe(30);
    expect(zonas[0].tempo_estimado_min).toBe(45);
  });
});

describe("validarZonas", () => {
  const base: ZonaEntrega = { nome: "Centro", pontos: quadrado, taxa: 5 };
  it("aceita lista válida", () => {
    expect(validarZonas([base])).toBeNull();
  });
  it("recusa nome vazio, poucos pontos, taxa negativa e nomes repetidos", () => {
    expect(validarZonas([{ ...base, nome: "" }])).toMatch(/nome/);
    expect(validarZonas([{ ...base, pontos: [[0, 0], [1, 1]] }])).toMatch(/3 pontos/);
    expect(validarZonas([{ ...base, taxa: -1 }])).toMatch(/taxa/);
    expect(validarZonas([base, { ...base, nome: "centro" }])).toMatch(/duas áreas/);
  });
});

describe("zonaDoPonto", () => {
  const a: ZonaEntrega = { nome: "A", pontos: quadrado, taxa: 5 };
  const b: ZonaEntrega = {
    nome: "B",
    pontos: [
      [5, 5],
      [5, 15],
      [15, 15],
      [15, 5],
    ],
    taxa: 8,
  };
  it("acha a zona que contém o ponto", () => {
    expect(zonaDoPonto([a, b], 2, 2)?.nome).toBe("A");
    expect(zonaDoPonto([a, b], 12, 12)?.nome).toBe("B");
  });
  it("sem zona cobrindo o ponto, devolve null", () => {
    expect(zonaDoPonto([a, b], 50, 50)).toBeNull();
  });
  it("respeita a ordem: a primeira que cobrir o ponto vale, mesmo que outra também cubra", () => {
    expect(zonaDoPonto([a, b], 7, 7)?.nome).toBe("A");
    expect(zonaDoPonto([b, a], 7, 7)?.nome).toBe("B");
  });
  it("zona desativada não conta", () => {
    expect(zonaDoPonto([{ ...a, ativa: false }, b], 2, 2)).toBeNull();
  });
  it("ponto sem coordenada devolve null", () => {
    expect(zonaDoPonto([a], null, null)).toBeNull();
  });
});
