import { describe, expect, it } from "vitest";
import { quando } from "./quando";

const agora = Date.parse("2026-12-28T22:00:00Z"); // 19h em Brasília

describe("quando", () => {
  it("fala como gente", () => {
    expect(quando("2026-12-28T21:55:00Z", agora)).toBe("agora há pouco");
    expect(quando("2026-12-28T12:05:00Z", agora)).toBe("hoje às 9h05");
    expect(quando("2026-12-27T23:30:00Z", agora)).toBe("ontem às 20h30");
    expect(quando("2026-12-12T15:00:00Z", agora)).toBe("12/12");
    expect(quando("2025-12-12T15:00:00Z", agora)).toBe("12/12/2025");
  });
  it("usa o dia de Brasília, não o do UTC", () => {
    expect(quando("2026-12-28T02:00:00Z", agora)).toBe("ontem às 23h00");
  });
});
