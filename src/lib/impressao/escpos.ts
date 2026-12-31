// Comanda em ESC/POS (bytes crus), pra imprimir direto via QZ Tray — sem
// abrir a janela de impressão do navegador. As linhas vêm de
// construir-comanda.ts: a MESMA fonte usada pela prévia em HTML (comanda.ts),
// então papel e tela nunca mais ficam desencontrados.
import ReceiptPrinterEncoder from "@point-of-sale/receipt-printer-encoder";
import { CONFIG_PADRAO, type ConfigImpressao } from "@/lib/impressao/config";
import type { PedidoAdmin } from "@/lib/types";
import { colunasAutomaticas, colunasEfetivas, colunasPorLargura, construirLinhasComanda } from "@/lib/impressao/construir-comanda";
import type { LinhaComanda } from "@/lib/impressao/linha-comanda";

export { colunasPorLargura, colunasAutomaticas, colunasEfetivas };

// A biblioteca só aceita um desses 5 valores pra "columns" (larguras de papel reais que ela conhece
// pra montar comandos internos de alinhamento/corte) — qualquer outro número lança erro na hora de
// criar o encoder. `colunas` do lojista (automática ou ajustada na mão, ex. 38) segue sendo usada de
// verdade pra quebrar o texto em linhas (`construirLinhasComanda`) e pro tamanho de letra da prévia em
// HTML; aqui só escolhemos, pro encoder em si, o valor suportado mais perto dela.
const COLUNAS_SUPORTADAS_ESCPOS = [32, 35, 42, 44, 48] as const;
function colunaSuportadaMaisPerto(colunas: number): number {
  return COLUNAS_SUPORTADAS_ESCPOS.reduce((melhor, v) => (Math.abs(v - colunas) < Math.abs(melhor - colunas) ? v : melhor));
}

function criarEncoder(colunas: number) {
  return new ReceiptPrinterEncoder({ language: "esc-pos", columns: colunaSuportadaMaisPerto(colunas), codepageMapping: "epson" });
}

function escreverLinhas(e: ReturnType<typeof criarEncoder>, linhas: LinhaComanda[], grande: boolean) {
  // Texto comum também sai em negrito (igual o DepoX já faz): térmica com
  // cabeça/fita gasta imprime o traço normal muito clarinho/desbotado — a
  // própria foto mandada pelo dono mostrava isso. `l.negrito` continua
  // existindo só pra destacar o que já é bold por cima do normal (não faz
  // diferença no ESC/POS, que só tem um nível de negrito).
  e.bold(true);
  for (const l of linhas) {
    e.align(l.alinhamento ?? "left");
    const base = l.tamanho === 2 ? 2 : 1;
    const tam = Math.min(grande ? base * 2 : base, 8); // GS ! só aceita 1-8
    e.size(tam, tam);
    e.line(l.texto);
  }
  e.bold(false);
  e.align("left").size(1, 1);
}

export function montarComandaEscPos(pedido: PedidoAdmin, nomeLoja: string, config: ConfigImpressao = CONFIG_PADRAO): Uint8Array {
  const colunas = colunasEfetivas(config);
  const e = criarEncoder(colunas);
  e.initialize().codepage("auto");
  const linhas = construirLinhasComanda(pedido, nomeLoja, config, colunas);
  const grande = config.tamanhoFonte === "grande";
  for (let i = 0; i < config.copias; i++) {
    escreverLinhas(e, linhas, grande);
    e.newline(3).cut("partial");
  }
  return e.encode();
}
