import type { DadosInsumos } from "@/lib/insumos/tipos";

/** Dados de demonstração (sem Supabase configurado). Nada aqui é salvo. */
export const insumosMock: DadosInsumos = {
  disponivel: true,
  demonstracao: true,
  lojaId: "",
  cancelamentos: [],
  ingredientes: [{ id: "cheddar", nome: "Cheddar", base: "g", saldo: 240, reservado: 0, minimo: 300, custo: 0.04 }],
  produtos: [
    { id: "x-bacon", nome: "X-Bacon", pausado: false, modo: "ficha", unidadesProntas: null, tamanhos: [], opcoes: [], linhas: [{ ingredienteId: "cheddar", tamanhoId: null, opcaoId: null, quantidade: 30 }] },
    { id: "combo-bacon", nome: "Combo Bacon", pausado: false, modo: "ficha", unidadesProntas: null, tamanhos: [], opcoes: [], linhas: [{ ingredienteId: "cheddar", tamanhoId: null, opcaoId: null, quantidade: 60 }] },
  ],
};
