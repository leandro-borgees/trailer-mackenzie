// Dados fictícios das telas gerenciais (modo demonstração).
import type { Lancamento } from "@/lib/operacao/analise";
import { dataSP, addDias } from "@/lib/fuso";
import { insumosMock } from "@/lib/mock/insumos";

const dia = (n: number) => dataSP(addDias(new Date(), n));
const [a, b] = insumosMock.ingredientes;

export const demoCompras = {
  fornecedores: [
    { id: "f1", nome: "Distribuidora Exemplo", contato: "(11) 90000-0002", prazo_dias: 2, ativo: true },
    { id: "f2", nome: "Padaria Modelo", contato: null, prazo_dias: 1, ativo: true },
  ],
  compras: [
    { id: "c1", fornecedor_id: "f1", data: dia(-3), referencia: "Nota 1023", status: "recebida" as const, itens: [{ ingrediente_id: a?.id ?? null, produto_id: null, quantidade: 5, unidade: a?.base === "un" ? "un" : a?.base === "ml" ? "L" : "kg", custo_total: 180 }] },
    { id: "c2", fornecedor_id: "f2", data: dia(0), referencia: null, status: "rascunho" as const, itens: [{ ingrediente_id: b?.id ?? null, produto_id: null, quantidade: 100, unidade: b?.base ?? "un", custo_total: null }] },
  ],
};

export function demoLancamentos(): Lancamento[] {
  const l = (id: string, categoria: string, descricao: string, valor: number, venc: number, pago: boolean, tipo: "despesa" | "receita" = "despesa"): Lancamento => ({
    id, tipo, categoria, descricao, valor, vencimento: dia(venc), pago_em: pago ? dia(venc) : null, cancelado_em: null, compra_id: null,
  });
  return [
    l("l1", "Aluguel", "Aluguel do ponto", 1800, -8, true),
    l("l2", "Energia e água", "Conta de luz", 420, -2, false),
    l("l3", "Equipe", "Diárias da semana", 650, 4, false),
    l("l4", "Insumos e mercadorias", "Compra de Distribuidora Exemplo", 180, -3, true),
    l("l5", "Outras receitas", "Venda para evento", 350, -1, true, "receita"),
  ];
}

export function demoConsumo() {
  return {
    porItem: new Map<string, number>(insumosMock.ingredientes.map((i, n) => [i.id, Math.max(1, Math.round(Number(i.saldo) * (0.4 + (n % 4) * 0.5)))])),
    perdas: new Map<string, number>(a ? [[a.id, 200]] : []),
  };
}
