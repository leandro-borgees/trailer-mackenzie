import type { Ingrediente, LinhaFicha } from "./calculo";

export interface ProdutoFicha {
  id: string;
  nome: string;
  /** pausado pelo lojista (disponivel_hoje = false); independe do saldo */
  pausado: boolean;
  modo: "sem" | "pronto" | "ficha";
  /** unidades do controle de produto pronto, quando houver */
  unidadesProntas: number | null;
  tamanhos: { id: string; nome: string }[];
  opcoes: { id: string; nome: string }[];
  linhas: LinhaFicha[];
  /** quantas unidades a receita escrita na ficha rende; as linhas continuam guardadas por unidade */
  rende?: number | null;
}

export interface DadosInsumos {
  disponivel: boolean;
  demonstracao?: boolean;
  lojaId: string;
  ingredientes: Ingrediente[];
  produtos: ProdutoFicha[];
  /** pedidos pagos e cancelados cujos ingredientes baixados ainda não voltaram nem viraram perda */
  cancelamentos: { pedidoId: string; codigo?: string; criadoEm: string; itens: string }[];
}

export const insumosVazio: DadosInsumos = { disponivel: false, lojaId: "", ingredientes: [], produtos: [], cancelamentos: [] };
