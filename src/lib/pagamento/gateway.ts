import { criarCobrancaCartaoPagBank, criarCobrancaPixPagBank } from "./pagbank";
import { criarCobrancaCartaoMercadoPago, criarCobrancaPixMercadoPago } from "./mercadopago";
import { getConfiguracaoPagamentoPublica, getConfiguracaoPagamentoSecreta } from "./configuracao";
import type { CriarCobrancaInput, GatewayPagamento, ResultadoCobranca } from "./tipos";

/** Gateway ativo agora mora no banco (Gestão > Pagamentos), não em env var —
 * o dono troca sem precisar de deploy. */
export async function gatewayAtivo(lojaId: string): Promise<GatewayPagamento> {
  const config = await getConfiguracaoPagamentoPublica(lojaId);
  return config.gatewayAtivo;
}

export async function criarCobranca(
  lojaId: string,
  input: CriarCobrancaInput,
  urlNotificacao: string,
): Promise<ResultadoCobranca> {
  const [publica, secreta] = await Promise.all([
    getConfiguracaoPagamentoPublica(lojaId),
    getConfiguracaoPagamentoSecreta(lojaId),
  ]);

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
