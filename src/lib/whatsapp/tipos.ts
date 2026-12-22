import type { EnderecoEntrada } from "@/lib/entrega/geocodificar";

export interface ItemRascunho {
  produto_id: string;
  tamanho_id: string | null;
  quantidade: number;
  observacoes: string | null;
  opcoes: { opcao_id: string; quantidade: number }[];
}

export interface Rascunho {
  id: string;
  versao: number;
  itens: ItemRascunho[];
  tipoEntrega: "retirada" | "entrega";
  entrega: Record<string, unknown> | null;
  taxa: number;
  distancia: number | null;
  metodo: "pix" | "cartao" | null;
  resumoVersao: number | null;
  resumoTotal: number | null;
  resumoMensagemId: string | null;
}

export type MudancaRascunho = Partial<Pick<Rascunho, "itens" | "tipoEntrega" | "entrega" | "taxa" | "distancia" | "metodo">>;

export interface ProdutoCardapio {
  id: string;
  nome: string;
  descricao: string | null;
  categoria: string | null;
  preco: number;
  disponivel: boolean;
  tamanhos: { id: string; nome: string; preco: number }[];
  grupos: { id: string; nome: string; minimo: number; maximo: number; opcoes: { id: string; nome: string; preco: number; disponivel: boolean }[] }[];
  /** percentual de promoção vigente (0 = sem promoção) */
  promocao: number;
}

export interface Conversa {
  id: string;
  lojaId: string;
  lojaSlug: string;
  lojaNome: string;
  telefone: string;
  nomeContato: string | null;
  estado: "bot" | "humano";
}

export interface Mensagem {
  id: string;
  /** ordem de chegada/saída no banco */
  seq: number;
  direcao: "entrada" | "saida";
  tipo: "text" | "audio" | "image" | "outro";
  texto: string | null;
  midiaId: string | null;
  criadoEm: number;
}

export interface Cotacao {
  total: number;
  taxa: number;
  itens: { nome: string; tamanho: string | null; quantidade: number; preco: number; opcoes: { nome: string; quantidade: number }[] | null; observacoes: string | null }[];
}

export type EntregaCotada =
  | { ok: true; taxa: number; distancia: number; endereco: Record<string, unknown> }
  | { ok: false; mensagem: string };

/** Recusa do banco com texto pro cliente ou código 'whatsapp_*' / 'entrega_regra_mudou'. */
export class ErroPedido extends Error {}

/** Tudo que o motor precisa do banco. `banco-supabase.ts` é o de verdade; os testes usam um em memória. */
export interface Banco {
  conversa(id: string): Promise<Conversa | null>;
  travar(conversaId: string, token: string): Promise<boolean>;
  destravar(conversaId: string, token: string): Promise<void>;
  /** entradas ainda não processadas, em ordem */
  pendentes(conversaId: string): Promise<Mensagem[]>;
  historico(conversaId: string, limite: number): Promise<Mensagem[]>;
  salvarTexto(mensagemId: string, texto: string): Promise<void>;
  marcarProcessadas(ids: string[]): Promise<void>;
  registrarSaida(conversaId: string, texto: string): Promise<string>;
  /** null = estourou o limite */
  reservarUso(conversaId: string, tipo: "llm" | "audio" | "imagem"): Promise<number | null>;
  registrarTokens(usoId: number, entrada: number, saida: number): Promise<void>;
  passarParaHumano(conversaId: string, motivo: string): Promise<void>;

  cardapio(lojaId: string): Promise<ProdutoCardapio[]>;
  rascunhoAberto(conversaId: string): Promise<Rascunho | null>;
  salvarRascunho(conversaId: string, mudanca: MudancaRascunho): Promise<Rascunho>;
  ultimoPedido(conversaId: string): Promise<{ pedidoId: string; status: string; criadoEm: number } | null>;
  cotarEntrega(lojaId: string, endereco: EnderecoEntrada): Promise<EntregaCotada>;
  /** garante o cliente técnico da conversa (nunca vincula conta existente pelo telefone) */
  garantirCliente(conversaId: string): Promise<void>;
  cotarPedido(rascunhoId: string): Promise<Cotacao>;
  registrarResumo(rascunhoId: string, versao: number, total: number, mensagemId: string): Promise<void>;
  recebePagamento(lojaId: string): Promise<boolean>;
  criarPedido(rascunhoId: string, versao: number, total: number, mensagemId: string): Promise<{ pedidoId: string; novo: boolean; total: number }>;
}
