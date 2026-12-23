import { describe, expect, it } from "vitest";
import { numeroDigitado as n } from "./numero";

describe("número digitado", () => {
  it("aceita vírgula ou ponto decimal e milhar", () => {
    expect([n("12,50"), n("12.50"), n("4.99"), n("1.000,50"), n("1.500"), n("20000"), n("abc"), n("")]).toEqual([12.5, 12.5, 4.99, 1000.5, 1500, 20000, 0, 0]);
  });
});
