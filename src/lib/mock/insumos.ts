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
    ...([["burger-classico", "Burger Clássico", 90], ["frango-grill", "Frango Grill", 40], ["burger-fresh", "Burger Fresh", 200]] as const).map(([id, nome, quantidade]) => ({ id, nome, pausado: false, modo: "ficha" as const, unidadesProntas: null, tamanhos: [], opcoes: [], linhas: [{ ingredienteId: "cheddar", tamanhoId: null, opcaoId: null, quantidade }] })),
  ],
};
