import type { Previsao } from "./previsao";

export interface ProdutoEstoque {
  produtoId: string;
  nome: string;
  categoria: string | null;
  temTamanhos: boolean;
  /** false = nunca ligado ou desligado pelo lojista */
  ativo: boolean;
  saldo: number;
  reservado: number;
  minimo: number | null;
  prazoDias: number | null;
  previsao: Previsao;
}

export type TipoMovimento = "inicial" | "entrada" | "perda" | "ajuste" | "venda" | "retorno" | "perda_cancelamento" | "regularizacao";

export interface MovimentoEstoque {
  id: number;
  produtoId: string;
  produto: string;
  tipo: TipoMovimento;
  delta: number;
  saldoDepois: number;
  motivo: string;
  pedidoId: string | null;
  codigo?: string | null;
  porUsuario: boolean;
  criadoEm: string;
}

/** Pedido pago, baixado e depois cancelado, esperando o lojista dizer se a unidade voltou. */
export interface CancelamentoPendente {
  pedidoId: string;
  codigo?: string;
  produtoId: string;
  produto: string;
  quantidade: number;
  criadoEm: string;
}

/** Pagamento aprovado quando já não havia unidade: o pedido espera o lojista liberar ou cancelar. */
export interface PagamentoSemEstoque {
  pedidoId: string;
  codigo?: string;
  valor: number;
  desde: string;
  itens: string;
}

export interface DadosEstoque {
  /** false = as tabelas não responderam (migration não aplicada ou banco fora) */
  disponivel: boolean;
  produtos: ProdutoEstoque[];
  movimentos: MovimentoEstoque[];
  cancelamentos: CancelamentoPendente[];
  pagamentosSemEstoque: PagamentoSemEstoque[];
  /** cancelados por falta de estoque que o lojista ainda não devolveu */
  estornosPendentes: PagamentoSemEstoque[];
  /** itens de marketplace sem produto correspondente, ainda não conferidos pelo lojista */
  semVinculo: { id: number; nome: string; quantidade: number }[];
}

export const ROTULO_MOVIMENTO: Record<TipoMovimento, string> = {
  inicial: "Contagem inicial",
  entrada: "Entrada",
  perda: "Perda",
  ajuste: "Ajuste por contagem",
  venda: "Venda",
  retorno: "Retorno ao estoque",
  perda_cancelamento: "Perda por cancelamento",
  regularizacao: "Regularização",
};
