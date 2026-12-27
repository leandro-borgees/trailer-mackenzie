import { describe, expect, it } from "vitest";
import { dentroDoHorario, escolher } from "./escolher";

const agora = new Date("2026-12-27T15:00:00Z"); // 12h em São Paulo
const ha = (dias: number) => new Date(agora.getTime() - dias * 86_400_000).toISOString();
const c = (cliente_id: string, dias: number) => ({ cliente_id, ultimo_pedido_em: ha(dias) });

describe("recuperação de cliente sumido", () => {
  it("pega quem passou do prazo, deixa os recentes e os antigos demais", () => {
    const lista = escolher([c("recente", 10), c("sumido", 31), c("antigo", 200)], new Set(["recente", "sumido", "antigo"]), [], agora, 30);
    expect(lista.map((x) => x.cliente_id)).toEqual(["sumido"]);
  });
  it("só avisa quem ligou as notificações", () => {
    expect(escolher([c("a", 40)], new Set(), [], agora, 30)).toEqual([]);
  });
  it("uma vez por sumiço: depois de um pedido novo, pode avisar de novo", () => {
    const enviados = [{ cliente_id: "a", ultimo_pedido_em: ha(40) }];
    expect(escolher([c("a", 40)], new Set(["a"]), enviados, agora, 30)).toEqual([]);
    expect(escolher([c("a", 35)], new Set(["a"]), enviados, agora, 30)).toHaveLength(1);
  });
  it("só manda entre 11h e 20h no fuso da loja", () => {
    expect(dentroDoHorario(agora, "SP")).toBe(true);
    expect(dentroDoHorario(new Date("2026-12-27T12:00:00Z"), "SP")).toBe(false);
    expect(dentroDoHorario(new Date("2026-12-27T23:00:00Z"), "SP")).toBe(false);
    expect(dentroDoHorario(new Date("2026-12-27T15:00:00Z"), "AC")).toBe(false);
  });
});
