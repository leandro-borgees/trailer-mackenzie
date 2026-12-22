export type MetodoPagamento = "pix" | "debito" | "credito";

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
  /** customer do Mercado Pago quando é um cartão salvo (preenchido pelo servidor) */
  clienteId?: string;
}

export interface CriarCobrancaInput {
  pedidoId: string;
  nomeLoja: string;
  valorCentavos: number;
  itens: ItemCobranca[];
  cliente: ClientePagamento;
  metodo: MetodoPagamento;
  cartao?: DadosCartao;
  /** X-Idempotency-Key fixa; sem ela cada chamada usa uma nova. */
  chaveIdempotencia?: string;
}

export interface CobrancaPixResultado {
  tipo: "pix";
  referenciaGateway: string;
  qrCodeTexto: string;
  qrCodeImagemUrl: string | null;
  /** só quando difere dos 15 min padrão */
  validadeMinutos?: number;
}

export interface CobrancaCartaoResultado {
  tipo: "cartao";
  referenciaGateway: string;
  status: "aprovado" | "recusado" | "em_analise";
  mensagem: string | null;
}

export type ResultadoCobranca = CobrancaPixResultado | CobrancaCartaoResultado;

export class ErroPagamento extends Error {
  /** status HTTP do gateway, quando a recusa veio dele */
  status?: number;
  constructor(message: string, status?: number) {
    super(message);
    this.status = status;
    this.name = "ErroPagamento";
  }
}
