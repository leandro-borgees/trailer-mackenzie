// Dados de demonstração (sem Supabase). Os números são fictícios.
import { conciliar } from "@/lib/financas/conciliacao";
import type { DadosConciliacao, ResumoCanais } from "@/lib/data/conciliacao";

export function mockResumo(): ResumoCanais {
  const linha = (id: string, canal: string, gateway: string | null, bruto: number, taxa: number | null) => ({ id, codigo: id, data: "2026-12-10", canal, gateway, brutoCentavos: bruto, descontoCentavos: 0, freteCentavos: 0, taxaCentavos: taxa, cancelado: false, origemTaxa: taxa === null ? "pendente no gateway" : "gateway" });
  return {
    fuso: "America/Sao_Paulo", de: "2026-11-17", ate: "2026-12-17",
    grupos: [
      { chave: "ifood|", canal: "ifood", gateway: null, pedidos: 2, brutoCentavos: 500000, descontoCentavos: 0, descontoDesconhecido: 2, freteCentavos: 0, taxasCentavos: 0, taxasPendentes: 0, canceladosCentavos: 0, liquidoEsperadoCentavos: null, ajustesCentavos: -300, ajustesLinhas: 1, liquidoComAjustesCentavos: null, motivoSemLiquido: "Comissão e repasse do iFood só aparecem depois de importar o extrato.", linhas: [linha("1842", "ifood", null, 250000, null), linha("1843", "ifood", null, 250000, null)] },
      { chave: "proprio|mercado_pago", canal: "proprio", gateway: "mercado_pago", pedidos: 1, brutoCentavos: 340000, descontoCentavos: 0, descontoDesconhecido: 0, freteCentavos: 0, taxasCentavos: 12000, taxasPendentes: 0, canceladosCentavos: 0, liquidoEsperadoCentavos: 328000, ajustesCentavos: 0, ajustesLinhas: 0, liquidoComAjustesCentavos: 328000, motivoSemLiquido: null, linhas: [linha("a1b2c3d4", "proprio", "mercado_pago", 340000, 12000)] },
    ],
  };
}

export function mockConciliacao(): DadosConciliacao {
  const l = (id: string, tipo: "previsto" | "repasse", v: number) => ({ id, origem: "ifood" as const, tipo, valorCentavos: v, data: "2026-12-10", repasse: "1842", pedido: null, previstoPara: "2026-12-10", linha: 1, descricao: null, loteNome: "demo.csv", bruto: { valor: (v / 100).toFixed(2).replace(".", ",") }, possivelDuplicidade: false, vinculo: null });
  const lancamentos = [l("p", "previsto", 54000), l("r", "repasse", 51000)];
  return {
    disponivel: true, fuso: "America/Sao_Paulo", lancamentos, pedidos: [], revisoes: [],
    lotes: [{ id: "x", origem: "ifood", nome: "demo.csv", ini: "2026-12-10", fim: "2026-12-10", novas: 2, duplicadas: 0, criadoEm: "2026-12-11T12:00:00Z", desfeito: false }],
    repasses: conciliar(lancamentos, [], [{ origem: "ifood", ini: "2026-12-01", fim: "2026-12-16" }], "2026-12-17"),
  };
}
