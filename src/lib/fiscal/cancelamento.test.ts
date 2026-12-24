import { describe, expect, it } from "vitest";
import { podeCancelar } from "./cancelamento";

const agora = new Date("2026-12-24T15:00:00Z");
const ha = (m: number) => new Date(agora.getTime() - m * 60_000).toISOString();

describe("podeCancelar", () => {
  it("só autorizada, e NFC-e só até 30 minutos", () => {
    expect(podeCancelar("nfce", "pendente", ha(1), agora).pode).toBe(false);
    expect(podeCancelar("nfce", "autorizada", ha(30), agora).pode).toBe(true);
    expect(podeCancelar("nfce", "autorizada", ha(31), agora).pode).toBe(false);
  });
});
