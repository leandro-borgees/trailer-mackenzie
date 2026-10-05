export type MetodoPagamento = "pix" | "debito" | "credito";
export type GatewayPagamento = "pagbank" | "mercado_pago";

export interface ClientePagamento {
  nome: string;
  email: string;
  celular: string;
  cpf: string;
}

export interface ItemCobranca {
  produtoId: string;
  nome: string;
  quantidade: number;
  precoCentavos: number;
}

/** Cartão já criptografado no navegador pelo SDK do gateway — o número em
 * texto puro nunca chega no nosso servidor. */
export interface DadosCartao {
  criptografado: string;
  parcelas: number;
  /** Bandeira (ex.: "visa", "master"), que o Brick do Mercado Pago informa; o Orders API exige. */
  bandeira?: string;
}

export interface CriarCobrancaInput {
  pedidoId: string;
  nomeLoja: string;
  valorCentavos: number;
  itens: ItemCobranca[];
  cliente: ClientePagamento;
  metodo: MetodoPagamento;
  cartao?: DadosCartao;
}

export interface CobrancaPixResultado {
  tipo: "pix";
  referenciaGateway: string;
  qrCodeTexto: string;
  qrCodeImagemUrl: string | null;
}

export interface CobrancaCartaoResultado {
  tipo: "cartao";
  referenciaGateway: string;
  status: "aprovado" | "recusado" | "em_analise";
  mensagem: string | null;
}

export type ResultadoCobranca = CobrancaPixResultado | CobrancaCartaoResultado;

export class ErroPagamento extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ErroPagamento";
  }
}
