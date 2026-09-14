import { criarCobrancaCartaoPagBank, criarCobrancaPixPagBank } from "./pagbank";
import { criarCobrancaCartaoMercadoPago, criarCobrancaPixMercadoPago } from "./mercadopago";
import type { CriarCobrancaInput, GatewayPagamento, ResultadoCobranca } from "./tipos";

/** Gateway usado pra novos pedidos — PagBank é o oficial, Mercado Pago é a
 * segunda opção, trocável por env var sem mexer no resto do sistema. */
export function gatewayAtivo(): GatewayPagamento {
  return process.env.GATEWAY_PAGAMENTO_ATIVO === "mercado_pago" ? "mercado_pago" : "pagbank";
}

export async function criarCobranca(input: CriarCobrancaInput, urlNotificacao: string): Promise<ResultadoCobranca> {
  const gateway = gatewayAtivo();

  if (gateway === "mercado_pago") {
    return input.metodo === "pix"
      ? criarCobrancaPixMercadoPago(input, urlNotificacao)
      : criarCobrancaCartaoMercadoPago(input, urlNotificacao);
  }

  return input.metodo === "pix"
    ? criarCobrancaPixPagBank(input, urlNotificacao)
    : criarCobrancaCartaoPagBank(input, urlNotificacao);
}
