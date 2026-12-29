import { describe, expect, it } from "vitest";
import { clienteRepetido, motivoDuplicado, nomeRepetido } from "./duplicados";
import { somarConsumo } from "./operacao/analise";

describe("duplicados", () => {
  it("acha nome repetido ignorando caixa e espaços", () => {
    expect(nomeRepetido(["P", " p "])).toBe(true);
    expect(nomeRepetido(["P", "G"])).toBe(false);
    expect(nomeRepetido(["X-Bacon", "x-bacon"], "X-Bacon")).toBe(true);
    expect(nomeRepetido(["X-Bacon", "Suco", "Suco"], "X-Bacon")).toBe(false);
  });
  it("acha cliente por nome ou celular", () => {
    const lista = [{ nome: "Ana Lima", celular: "(11) 98888-7777" }];
    expect(clienteRepetido(lista, "ana lima", "")).toBe(lista[0]);
    expect(clienteRepetido(lista, "Outra", "11988887777")).toBe(lista[0]);
    expect(clienteRepetido(lista, "Outra", "")).toBeUndefined();
  });
  it("motivoDuplicado também compara e-mail e diz o motivo", () => {
    const lista = [{ nome: "Ana Lima", celular: "(11) 98888-7777", email: "ana@x.com" }];
    expect(motivoDuplicado(lista, "ana lima", "", "")).toBe("mesmo nome");
    expect(motivoDuplicado(lista, "Outra", "11988887777", "")).toBe("mesmo celular");
    expect(motivoDuplicado(lista, "Outra", "", "ANA@X.COM")).toBe("mesmo e-mail");
    expect(motivoDuplicado(lista, "Outra", "", "")).toBeNull();
  });
});

describe("somarConsumo", () => {
  it("venda que voltou ao estoque não conta; a que virou perda conta", () => {
    const m = (tipo: string, delta: number, pedidoId: string | null) => ({ item: "pao", tipo, delta, pedidoId });
    const r = somarConsumo([m("venda", -2, "a"), m("venda", -3, "b"), m("venda", -1, "c"), m("retorno", 2, "a"), m("perda_cancelamento", 0, "c"), m("perda", -4, null)]);
    expect(r.porItem.get("pao")).toBe(4);
    expect(r.perdas.get("pao")).toBe(4);
  });
});
