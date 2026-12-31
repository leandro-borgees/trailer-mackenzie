// Comanda em ESC/POS (bytes crus), pra imprimir direto via QZ Tray — sem
// abrir a janela de impressão do navegador. As linhas vêm de
// construir-comanda.ts: a MESMA fonte usada pela prévia em HTML (comanda.ts),
// então papel e tela nunca mais ficam desencontrados.
import ReceiptPrinterEncoder from "@point-of-sale/receipt-printer-encoder";
import { CONFIG_PADRAO, type ConfigImpressao } from "@/lib/impressao/config";
import type { PedidoAdmin } from "@/lib/types";
import { colunasPorLargura, construirLinhasComanda } from "@/lib/impressao/construir-comanda";
import type { LinhaComanda } from "@/lib/impressao/linha-comanda";

export { colunasPorLargura };

function criarEncoder(colunas: number) {
  return new ReceiptPrinterEncoder({ language: "esc-pos", columns: colunas, codepageMapping: "epson" });
}

function escreverLinhas(e: ReturnType<typeof criarEncoder>, linhas: LinhaComanda[]) {
  for (const l of linhas) {
    e.align(l.alinhamento ?? "left");
    if (l.negrito) e.bold(true);
    e.size(l.tamanho === 2 ? 2 : 1, l.tamanho === 2 ? 2 : 1);
    e.line(l.texto);
    if (l.negrito) e.bold(false);
  }
  e.align("left").size(1, 1);
}

export function montarComandaEscPos(pedido: PedidoAdmin, nomeLoja: string, config: ConfigImpressao = CONFIG_PADRAO): Uint8Array {
  const colunas = colunasPorLargura(config.largura);
  const e = criarEncoder(colunas);
  e.initialize().codepage("auto");
  const linhas = construirLinhasComanda(pedido, nomeLoja, config, colunas);
  for (let i = 0; i < config.copias; i++) {
    escreverLinhas(e, linhas);
    e.newline(3).cut("partial");
  }
  return e.encode();
}
