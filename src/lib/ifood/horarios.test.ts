import { describe, expect, it } from "vitest";
import { deIfood, paraIfood, validarTurnos } from "./horarios";

describe("horários do iFood", () => {
  it("converte ida e volta, inclusive virando a noite", () => {
    const api = [{ dayOfWeek: "FRIDAY" as const, start: "19:00:00", duration: 420 }];
    const tela = deIfood(api);
    expect(tela).toEqual([{ dia: "FRIDAY", abre: "19:00", fecha: "02:00" }]);
    expect(paraIfood(tela)).toEqual(api);
  });
  it("aceita vários turnos no dia sem sobreposição", () => {
    expect(validarTurnos([{ dia: "MONDAY", abre: "11:00", fecha: "14:00" }, { dia: "MONDAY", abre: "14:00", fecha: "22:00" }])).toBeNull();
  });
  it("recusa sobreposição no mesmo dia, na virada e de domingo pra segunda", () => {
    expect(validarTurnos([{ dia: "MONDAY", abre: "11:00", fecha: "14:00" }, { dia: "MONDAY", abre: "13:00", fecha: "22:00" }])).toMatch("sobrepostos");
    expect(validarTurnos([{ dia: "MONDAY", abre: "20:00", fecha: "02:00" }, { dia: "TUESDAY", abre: "01:00", fecha: "05:00" }])).toMatch("sobrepostos");
    expect(validarTurnos([{ dia: "SUNDAY", abre: "22:00", fecha: "03:00" }, { dia: "MONDAY", abre: "02:00", fecha: "05:00" }])).toMatch("sobrepostos");
  });
  it("recusa lista vazia e hora inválida", () => {
    expect(validarTurnos([])).not.toBeNull();
    expect(validarTurnos([{ dia: "MONDAY", abre: "25:00", fecha: "02:00" }])).not.toBeNull();
  });
});
