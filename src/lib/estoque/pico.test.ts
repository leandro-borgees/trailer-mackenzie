import { describe, expect, it } from "vitest";
import { avaliar, avaliarProduto, classificar, faixasDisponiveis, minutoLocal, picoSugerido, rotuloFaixa, amostras, emRisco, type ProdutoPico } from "./pico";
import { normalizarHorario } from "@/lib/loja/horario";

const DIA = 1440;
const SEMANA = 7 * DIA;
const em = (iso: string) => Date.parse(`${iso}:00Z`) / 60_000; // já é "minuto local"
const agora = em("2026-12-18T17:00"); // sexta, 17h
const faixa = { ini: em("2026-12-18T19:00"), fim: em("2026-12-18T21:00") };
const semanas = [1, 2, 3, 4, 5, 6, 7, 8];
const pedidos = semanas.map((k) => faixa.ini - k * SEMANA + 10);

function produto(porTurno: number[], extra: Partial<ProdutoPico> = {}): ProdutoPico {
  return {
    id: "a",
    nome: "Coca-Cola lata",
    saldo: 12,
    reservado: 0,
    minimo: null,
    criadoEm: 0,
    controleDesde: 0,
    vendas: porTurno.map((q, i) => [faixa.ini - (i + 1) * SEMANA + 30, q] as [number, number]),
    saldos: [],
    ...extra,
  };
}
// quartis desta série: 18 e 22
const historico = [16, 18, 18, 19, 21, 22, 22, 25];

describe("classificação", () => {
  it.each([
    [12, "falta"],
    [17, "falta"],
    [18, "pode_faltar"],
    [20, "pode_faltar"],
    [21, "pode_faltar"],
    [22, "suficiente"],
    [30, "suficiente"],
  ])("faixa 18–22, saldo %i → %s", (saldo, esperado) => {
    expect(classificar(saldo, 18, 22)).toBe(esperado);
  });

  it.each([
    [12, "falta"],
    [20, "pode_faltar"],
    [22, "suficiente"],
  ])("do histórico até o estado: saldo %i → %s", (saldo, esperado) => {
    const i = avaliarProduto(produto(historico, { saldo }), pedidos, faixa, agora);
    expect(i.previsto).toEqual({ min: 18, max: 22 });
    expect(i.estado).toBe(esperado);
  });

  it("compara com o disponível, não com a quantidade física", () => {
    expect(avaliarProduto(produto(historico, { saldo: 22, reservado: 5 }), pedidos, faixa, agora).estado).toBe("falta");
  });
});

describe("turnos comparáveis", () => {
  it("conta turno com operação e zero vendas", () => {
    expect(amostras(produto([5, 0, 5]), pedidos, faixa).valores).toHaveLength(8);
  });
  it("não conta semana em que a loja não operou", () => {
    expect(amostras(produto([]), pedidos.slice(0, 5), faixa).valores).toHaveLength(5);
  });
  it("não conta turno anterior ao cadastro", () => {
    expect(amostras(produto([], { criadoEm: faixa.ini - 3 * SEMANA }), pedidos, faixa).valores).toHaveLength(3);
  });
  it("não conta turno sem venda em que o saldo estava zerado", () => {
    const p = produto([9], { saldos: [[faixa.ini - 9 * SEMANA, 0], [faixa.ini - 2.5 * SEMANA, 40]] });
    expect(amostras(p, pedidos, faixa).valores).toEqual([0, 9]);
  });
  it("conta, e avisa, os turnos de antes de o controle de estoque existir", () => {
    expect(amostras(produto(historico, { controleDesde: faixa.ini - 2.5 * SEMANA }), pedidos, faixa).semControle).toBe(6);
  });
  it("só conta vendas dentro da faixa", () => {
    const p = produto([], { vendas: [[faixa.ini - SEMANA - 1, 99], [faixa.fim - SEMANA, 99]] });
    expect(amostras(p, pedidos, faixa).valores.every((v) => v === 0)).toBe(true);
  });
  it("com menos de 4 turnos, histórico insuficiente e sem número inventado", () => {
    const i = avaliarProduto(produto(historico, { minimo: 6 }), pedidos.slice(0, 3), faixa, agora);
    expect(i).toMatchObject({ estado: "insuficiente", previsto: null, turnos: 3, minimo: 6 });
  });
});

describe("saldo até o começo da faixa", () => {
  it("desconta o que costuma sair de agora até a faixa começar", () => {
    const vendas = semanas.flatMap((k) => [
      [faixa.ini - k * SEMANA - 60, 4],
      [faixa.ini - k * SEMANA + 30, 20],
    ]) as [number, number][];
    const i = avaliarProduto(produto([], { saldo: 23, vendas }), pedidos, faixa, agora);
    expect(i).toMatchObject({ antesDaFaixa: 4, comparado: 19, previsto: { min: 20, max: 20 }, estado: "falta" });
  });
  it("faixa de outro dia: compara com o saldo de agora", () => {
    const depois = { ini: faixa.ini + 2 * DIA, fim: faixa.fim + 2 * DIA };
    const peds = semanas.map((k) => depois.ini - k * SEMANA);
    expect(avaliarProduto(produto([]), peds, depois, agora).antesDaFaixa).toBeNull();
  });
  it("faixa em andamento: estima só o que falta dela", () => {
    const vendas = semanas.flatMap((k) => [
      [faixa.ini - k * SEMANA + 10, 15],
      [faixa.ini - k * SEMANA + 100, 3],
    ]) as [number, number][];
    expect(avaliarProduto(produto([], { vendas }), pedidos, faixa, faixa.ini + 60).previsto).toEqual({ min: 3, max: 3 });
  });
});

describe("faixas e pico", () => {
  const horario = normalizarHorario([
    { dia: 5, ativo: true, abre: "18:00", fecha: "23:00" },
    { dia: 6, ativo: true, abre: "20:00", fecha: "02:00" },
  ]);
  it("só oferece faixas dentro do expediente", () => {
    const hoje = faixasDisponiveis(horario, agora).filter((f) => f.ini < faixa.ini + 6 * 60);
    expect(hoje.map((f) => rotuloFaixa(f, agora))).toEqual(["Hoje, 18h–20h", "Hoje, 19h–21h", "Hoje, 20h–22h", "Hoje, 21h–23h"]);
  });
  it("some com a faixa que já acabou", () => {
    expect(faixasDisponiveis(horario, em("2026-12-18T20:30")).map((f) => rotuloFaixa(f, em("2026-12-18T20:30")))).not.toContain("Hoje, 18h–20h");
  });
  it("expediente que vira a noite continua disponível depois da meia-noite", () => {
    const madrugada = em("2026-12-20T00:30");
    expect(faixasDisponiveis(horario, madrugada).map((f) => rotuloFaixa(f, madrugada))).toContain("Ontem, 23h–1h");
  });
  it("escolhe a faixa com mais pedidos no próximo dia aberto", () => {
    const tarde = semanas.flatMap((k) => [0, 1, 2].map((n) => em("2026-12-18T21:10") - k * SEMANA + n));
    expect(picoSugerido(faixasDisponiveis(horario, agora), tarde, agora)).toEqual({ ini: em("2026-12-18T20:00"), fim: em("2026-12-18T22:00") });
  });
  it("sem histórico não aponta pico", () => {
    expect(picoSugerido(faixasDisponiveis(horario, agora), [], agora)).toBeNull();
  });
  it("converte pro fuso da loja", () => {
    expect(minutoLocal("2026-12-18T22:00:00Z", "America/Sao_Paulo")).toBe(em("2026-12-18T19:00"));
    expect(minutoLocal("2026-12-18T22:00:00Z", "America/Rio_Branco")).toBe(em("2026-12-18T17:00"));
  });
});

describe("lista", () => {
  it("ordena pela urgência e conta o risco", () => {
    const itens = avaliar(
      [produto(historico, { id: "ok", saldo: 30 }), produto(historico, { id: "pode", saldo: 20 }), produto(historico, { id: "falta", saldo: 12 })],
      pedidos,
      faixa,
      agora,
    );
    expect(itens.map((i) => i.id)).toEqual(["falta", "pode", "ok"]);
    expect(itens.filter(emRisco)).toHaveLength(2);
  });
});
