import { describe, expect, it } from "vitest";
import { addDias, dataSP, inicioDoDiaSPemUTC } from "./fuso";

describe("dataSP", () => {
  it("formata uma data UTC no fuso America/Sao_Paulo (UTC-03:00)", () => {
    // 02:30 UTC de 10/jan ainda é 09/jan às 23:30 em SP.
    expect(dataSP(new Date("2026-01-10T02:30:00.000Z"))).toBe("2026-01-09");
    // 03:30 UTC de 10/jan já virou 10/jan às 00:30 em SP.
    expect(dataSP(new Date("2026-01-10T03:30:00.000Z"))).toBe("2026-01-10");
  });
});

describe("inicioDoDiaSPemUTC", () => {
  it("converte YYYY-MM-DD (meia-noite em SP) pro instante UTC equivalente", () => {
    expect(inicioDoDiaSPemUTC("2026-01-10").toISOString()).toBe("2026-01-10T03:00:00.000Z");
  });

  it("é a inversa de dataSP no início do dia", () => {
    const inicio = inicioDoDiaSPemUTC("2026-03-05");
    expect(dataSP(inicio)).toBe("2026-03-05");
  });
});

describe("addDias", () => {
  it("soma e subtrai dias preservando o horário", () => {
    const base = new Date("2026-01-10T03:00:00.000Z");
    expect(addDias(base, 1).toISOString()).toBe("2026-01-11T03:00:00.000Z");
    expect(addDias(base, -1).toISOString()).toBe("2026-01-09T03:00:00.000Z");
  });

  it("atravessa virada de mês corretamente", () => {
    const base = new Date("2026-01-31T03:00:00.000Z");
    expect(addDias(base, 1).toISOString()).toBe("2026-02-01T03:00:00.000Z");
  });
});
