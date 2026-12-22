import { criarCobrancaCartaoMercadoPago, criarCobrancaPixMercadoPago } from "./mercadopago";
import { getConfiguracaoPagamentoSecreta } from "./configuracao";
import type { CriarCobrancaInput, ResultadoCobranca } from "./tipos";

/** O Mercado Pago é o único gateway. O webhook é cadastrado no painel dele, não vai na cobrança. */
export async function criarCobranca(lojaId: string, input: CriarCobrancaInput): Promise<ResultadoCobranca> {
  const secreta = await getConfiguracaoPagamentoSecreta(lojaId);
  const accessToken = secreta.mercadoPagoAccessToken ?? "";
  return input.metodo === "pix"
    ? criarCobrancaPixMercadoPago(accessToken, input)
    : criarCobrancaCartaoMercadoPago(accessToken, input);
}
