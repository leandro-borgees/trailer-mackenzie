import { describe, expect, it } from "vitest";
import { estimarChegada } from "./rastreio";

const agora = Date.parse("2026-12-15T12:00:00Z");
const em = (lat: number, segAtras = 5) => ({ lat, lng: -49.27, atualizado_em: new Date(agora - segAtras * 1000).toISOString() });
const casa = { lat: -16.7, lng: -49.27 };

describe("estimarChegada", () => {
  it("dá minutos pela distância", () => {
    // ~2,22 km em linha reta → ~3,1 km de rua a 22 km/h → 9 min
    expect(estimarChegada(em(-16.68), casa, agora)).toEqual({ tipo: "minutos", min: 9 });
  });
  it("perto do destino está chegando", () => {
    expect(estimarChegada(em(-16.701), casa, agora)).toEqual({ tipo: "chegando" });
  });
  it("sem destino confiável não inventa minutos", () => {
    expect(estimarChegada(em(-16.68), null, agora)).toEqual({ tipo: "sem_estimativa" });
  });
  it("posição velha não mostra minutos", () => {
    expect(estimarChegada(em(-16.68, 180), casa, agora)).toEqual({ tipo: "desatualizada", haMin: 3 });
  });
});
