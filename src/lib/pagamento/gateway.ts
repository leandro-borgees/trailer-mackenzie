import { criarCobrancaCartaoPagBank, criarCobrancaPixPagBank } from "./pagbank";
import { criarCobrancaCartaoMercadoPago, criarCobrancaPixMercadoPago } from "./mercadopago";
import { getConfiguracaoPagamentoPublica, getConfiguracaoPagamentoSecreta } from "./configuracao";
import type { CriarCobrancaInput, GatewayPagamento, ResultadoCobranca } from "./tipos";

/** Gateway ativo agora mora no banco (Gestão > Pagamentos), não em env var —
 * o dono troca sem precisar de deploy. */
export async function gatewayAtivo(): Promise<GatewayPagamento> {
  const config = await getConfiguracaoPagamentoPublica();
  return config.gatewayAtivo;
}

export async function criarCobranca(input: CriarCobrancaInput, urlNotificacao: string): Promise<ResultadoCobranca> {
  const [publica, secreta] = await Promise.all([getConfiguracaoPagamentoPublica(), getConfiguracaoPagamentoSecreta()]);

  if (publica.gatewayAtivo === "mercado_pago") {
    const accessToken = secreta.mercadoPagoAccessToken ?? "";
    return input.metodo === "pix"
      ? criarCobrancaPixMercadoPago(accessToken, input, urlNotificacao)
      : criarCobrancaCartaoMercadoPago(accessToken, input, urlNotificacao);
  }

  const credenciaisPagBank = { token: secreta.pagbankToken ?? "", ambiente: secreta.pagbankAmbiente };
  return input.metodo === "pix"
    ? criarCobrancaPixPagBank(credenciaisPagBank, input, urlNotificacao)
    : criarCobrancaCartaoPagBank(credenciaisPagBank, input, urlNotificacao);
}
