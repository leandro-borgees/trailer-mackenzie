import { describe, expect, it } from "vitest";
import { paraDepois } from "./agendados";

const agora = new Date("2026-12-27T15:00:00Z");
const p = (agendado_para?: string) => ({ origem_dados: agendado_para ? { agendado_para } : null });

describe("agendado fora da produção até chegar a hora", () => {
  it("segura o que é pra mais tarde que o tempo de preparo", () => {
    expect(paraDepois(p("2026-12-28T15:00:00Z"), agora, 20)).toBe(true);
    expect(paraDepois(p("2026-12-27T15:15:00Z"), agora, 20)).toBe(false);
    expect(paraDepois(p("2026-12-27T14:00:00Z"), agora, 20)).toBe(false);
    expect(paraDepois(p(), agora, 20)).toBe(false);
  });
});
