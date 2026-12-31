import { CONFIG_PADRAO, lerConfigImpressaoAtual, lerImpressoraQz, slugAtual, type ConfigImpressao } from "@/lib/impressao/config";
import { colunasEfetivas, construirLinhasComanda } from "@/lib/impressao/construir-comanda";
import { montarComandaEscPos } from "@/lib/impressao/escpos";
import { imprimirQz } from "@/lib/impressao/qz";
import type { LinhaComanda } from "@/lib/impressao/linha-comanda";
import type { PedidoAdmin } from "@/lib/types";

/** Escapa texto vindo do cliente (nome, observações) antes de virar HTML —
 * a comanda é montada como HTML e aberta num iframe do mesmo domínio. */
export function escaparHtml(texto: string): string {
  return texto
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** Comanda pra impressora térmica de cupom (papel de 80 mm, ~72 mm úteis).
 * As linhas são as MESMAS que vão pra térmica (ver construir-comanda.ts),
 * desenhadas em fonte monoespaçada com o tamanho calculado pra caber exatamente
 * as colunas do papel — antes o HTML usava caixas flexíveis com fonte comum,
 * que quebrava o nome do produto numa largura diferente da térmica e sem
 * recuo (a continuação do nome parecia um item novo, solto, na coluna 0). */
export function montarComandaHtml(pedido: PedidoAdmin, nomeLoja: string, config: ConfigImpressao = CONFIG_PADRAO): string {
  const colunas = colunasEfetivas(config);
  const linhas = construirLinhasComanda(pedido, nomeLoja, config, colunas);
  // "Grande" não precisa de multiplicador extra aqui: a fonte já é calculada pra
  // `colunas` caracteres caberem exatamente na largura do papel (abaixo) — reduzir
  // as colunas (pra compensar o "Grande" na térmica) já deixa a fonte maior
  // sozinha. Um *2 extra aqui dobraria duas vezes e cortaria a prévia à toa.
  const corpo = linhasParaHtml(linhas);
  const larguraMm = config.largura === 58 ? 50 : 72;
  // Fonte calculada pra caber exatamente `colunas` caracteres por linha (Courier
  // tem largura de 0,6 em), igual à térmica — garante o mesmo alinhamento.
  const fonteMm = (larguraMm / (colunas * 0.6)).toFixed(3);

  return `<!doctype html>
<html lang="pt-BR"><head><meta charset="utf-8"><title>Pedido</title>
<style>
  @page { size: ${config.largura}mm auto; margin: 0; }
  * { box-sizing: border-box; }
  body { width: ${larguraMm}mm; margin: 0 auto; padding: 4mm 0; font: ${fonteMm}mm/1.35 "Courier New", Courier, monospace; color: #000; }
  div { white-space: pre; overflow: hidden; }
</style></head>
<body>
${Array.from({ length: config.copias }, () => corpo).join('<div style="break-after:page"></div>')}
</body></html>`;
}

function linhasParaHtml(linhas: LinhaComanda[]): string {
  return linhas
    .map((l) => {
      const estilo = [
        `text-align:${l.alinhamento ?? "left"}`,
        l.negrito ? "font-weight:700" : "",
        l.tamanho === 2 ? "font-size:1.6em" : "",
      ]
        .filter(Boolean)
        .join(";");
      return `<div style="${estilo}">${escaparHtml(l.texto) || "&nbsp;"}</div>`;
    })
    .join("");
}

/** Imprime a comanda: SÓ via QZ Tray, direto na térmica, sem janela nenhuma.
 * Sem impressora QZ escolhida (Gestão > Impressão) ou se a impressão falhar,
 * joga o erro pra quem chamou avisar o lojista — não existe mais impressão
 * pelo navegador (removida a pedido do dono em 31/12/2026: a janela de
 * impressão do Chrome saía com o texto desbotado e exigia confirmar na mão). */
export async function imprimirComanda(pedido: PedidoAdmin, nomeLoja: string, configManual?: ConfigImpressao, opcoes: { rapido?: boolean } = {}): Promise<void> {
  const config = configManual ?? lerConfigImpressaoAtual();
  const slug = slugAtual();
  const impressoraQz = slug ? lerImpressoraQz(slug) : "";
  if (!impressoraQz) throw new Error("Escolha a impressora em Gestão > Impressão.");
  await imprimirQz(impressoraQz, montarComandaEscPos(pedido, nomeLoja, config), opcoes);
}
