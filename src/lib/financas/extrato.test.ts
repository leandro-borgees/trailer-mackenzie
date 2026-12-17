import { describe, expect, it } from "vitest";
import { lerCsvExtrato, lerData, lerValorCentavos, MODELO_CSV } from "./extrato";

describe("valores e datas", () => {
  it("converte reais para centavos sem float", () => {
    expect(lerValorCentavos("R$ 1.234,56")).toBe(123456);
    expect(lerValorCentavos("1234.56")).toBe(123456);
    expect(lerValorCentavos("0,29")).toBe(29);
    expect(lerValorCentavos("-10,5")).toBe(-1050);
    expect(lerValorCentavos("1,234")).toBeNull();
    expect(lerValorCentavos("abc")).toBeNull();
  });
  it("aceita as duas datas e recusa as impossíveis", () => {
    expect(lerData("31/12/2026")).toBe("2026-12-31");
    expect(lerData("2026-12-31")).toBe("2026-12-31");
    expect(lerData("31/02/2026")).toBeNull();
  });
});

describe("CSV padronizado", () => {
  it("lê o modelo para baixar sem erros, com sinais corretos", () => {
    const r = lerCsvExtrato(MODELO_CSV);
    expect(r.erros).toEqual([]);
    expect(r.linhas.map((l) => [l.tipo, l.valorCentavos])).toEqual([["previsto", 54000], ["repasse", 51000], ["estorno", -1250]]);
    expect(r.periodoIni).toBe("2026-12-05");
    expect(r.periodoFim).toBe("2026-12-11");
    expect(r.linhas[1].bruto.valor).toBe("510,00");
  });
  it("aponta linha e motivo, e segue com as válidas", () => {
    const r = lerCsvExtrato("data;tipo;valor\r\n01/12/2026;repasse;10,00\r\n99/12/2026;repasse;10,00\r\n02/12/2026;foo;1\r\n03/12/2026;ajuste;5,00\r\n04/12/2026;repasse;-3,00;");
    expect(r.linhas).toHaveLength(2);
    expect(r.erros.map((e) => e.linha)).toEqual([3, 4, 5]);
  });
  it("sentido contra o sinal é erro; ajuste com sinal vale", () => {
    const r = lerCsvExtrato("data;tipo;valor;sentido\n01/12/2026;taxa;-2,00;credito\n01/12/2026;ajuste;-2,00;\n01/12/2026;ajuste;2,00;debito");
    expect(r.erros.map((e) => e.linha)).toEqual([2]);
    expect(r.linhas.map((l) => l.valorCentavos)).toEqual([-200, -200]);
  });
  it("recusa coluna desconhecida, faltando e limites", () => {
    expect(lerCsvExtrato("data;valor\n1;1").erroGeral).toMatch(/obrigat/);
    expect(lerCsvExtrato("data;tipo;valor;saldo\n").erroGeral).toMatch(/desconhecida/);
    expect(lerCsvExtrato("x".repeat(3 * 1024 * 1024)).erroGeral).toMatch(/2 MB/);
  });
  it("campos com aspas e ponto e vírgula dentro", () => {
    const r = lerCsvExtrato('data;tipo;valor;descricao\n01/12/2026;repasse;1,00;"a;b ""c"""');
    expect(r.linhas[0].descricao).toBe('a;b "c"');
  });
});
