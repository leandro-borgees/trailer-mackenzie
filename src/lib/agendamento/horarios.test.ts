import { describe, expect, it } from "vitest";
import { horariosParaAgendar } from "./horarios";

// domingo 27/12/2026, 10h em São Paulo
const agora = new Date("2026-12-27T13:00:00Z");
const semana = Array.from({ length: 7 }, (_, dia) => ({ dia, ativo: dia !== 0, abre: "18:00", fecha: "19:00" }));
const cfg = { ativo: true, antecedenciaMin: 60, dias: 2, horario: semana, uf: "SP" };

describe("horários para agendar", () => {
  it("de meia em meia hora, só quando a loja abre", () => {
    expect(horariosParaAgendar(cfg, agora).map((h) => h.rotulo)).toEqual(["amanhã 18:00", "amanhã 18:30"]);
  });
  it("respeita a antecedência", () => {
    const hoje = { ...cfg, dias: 1, horario: semana.map((d) => ({ ...d, ativo: true, abre: "10:00", fecha: "12:30" })) };
    expect(horariosParaAgendar(hoje, agora).map((h) => h.rotulo).slice(0, 4)).toEqual(["hoje 11:00", "hoje 11:30", "hoje 12:00", "amanhã 10:00"]);
  });
  it("desligado não oferece nada", () => {
    expect(horariosParaAgendar({ ...cfg, ativo: false }, agora)).toEqual([]);
    expect(horariosParaAgendar(null, agora)).toEqual([]);
  });
});
