import { criarCobrancaCartaoPagBank, criarCobrancaPixPagBank } from "./pagbank";
import { ErroPagamento, type CriarCobrancaInput, type GatewayPagamento, type ResultadoCobranca } from "./tipos";

/** Gateway usado pra novos pedidos — PagBank é o oficial. Mercado Pago fica
 * pronto no código como segunda opção (ver gateway.ts quando implementado),
 * trocável por env var sem mexer no resto do sistema. */
export function gatewayAtivo(): GatewayPagamento {
  return process.env.GATEWAY_PAGAMENTO_ATIVO === "mercado_pago" ? "mercado_pago" : "pagbank";
}

export async function criarCobranca(input: CriarCobrancaInput, urlNotificacao: string): Promise<ResultadoCobranca> {
  const gateway = gatewayAtivo();

  if (gateway === "mercado_pago") {
    throw new ErroPagamento("Gateway Mercado Pago ainda não implementado.");
  }

  return input.metodo === "pix"
    ? criarCobrancaPixPagBank(input, urlNotificacao)
    : criarCobrancaCartaoPagBank(input, urlNotificacao);
}
