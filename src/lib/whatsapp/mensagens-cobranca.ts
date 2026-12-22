// Texto que o cliente recebe no chat quando o pedido precisa (ou não) de pagamento.
import type { ResultadoCobranca } from "./cobranca";
import { criarTokenPagamento } from "./link";

export const linkCartao = (base: string, pedidoId: string) => `${base}/pagar/${criarTokenPagamento(pedidoId)}`;

/** Lança quando o bot não tem o que mandar: o motor chama a loja. */
export function textoCobranca(r: ResultadoCobranca, link: string): string[] {
  switch (r.estado) {
    case "pix":
      // o código vai sozinho numa mensagem, pra copiar com um toque
      return [`Segue o Pix copia e cola (vale ${r.validadeMinutos ?? 15} min). É só copiar a próxima mensagem 👇`, r.codigo, `Prefere cartão? ${link}`];
    case "paga":
      return ["O pagamento desse pedido já chegou, não precisa pagar de novo 😉"];
    case "ocupada":
      return ["Tem um pagamento desse pedido sendo conferido. Aguarda um pouquinho antes de tentar outro, tá?"];
    default:
      throw new Error(`cobrança: ${r.estado}`);
  }
}
