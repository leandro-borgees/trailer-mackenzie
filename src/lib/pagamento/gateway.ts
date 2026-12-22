import { criarCobrancaCartaoMercadoPago, criarCobrancaPixMercadoPago } from "./mercadopago";
import { getConfiguracaoPagamentoSecreta } from "./configuracao";
import { comissaoDaLoja } from "./comissao";
import { criarCartaoComComissao, criarPixComComissao } from "./mercadopago-payments";
import type { CriarCobrancaInput, ResultadoCobranca } from "./tipos";

/** O Mercado Pago é o único gateway. O webhook é cadastrado no painel dele, não vai na cobrança. */
export async function criarCobranca(lojaId: string, input: CriarCobrancaInput): Promise<ResultadoCobranca> {
  const secreta = await getConfiguracaoPagamentoSecreta(lojaId);
  const accessToken = secreta.mercadoPagoAccessToken ?? "";
  // comissão só com conta conectada por OAuth e menor que o total; senão, a cobrança de sempre
  const comissao = await comissaoDaLoja(secreta.conexaoOAuth);
  if (comissao > 0 && comissao < input.valorCentavos) {
    return input.metodo === "pix"
      ? criarPixComComissao(accessToken, input, comissao)
      : criarCartaoComComissao(accessToken, input, comissao);
  }
  return input.metodo === "pix"
    ? criarCobrancaPixMercadoPago(accessToken, input)
    : criarCobrancaCartaoMercadoPago(accessToken, input);
}
