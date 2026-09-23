import { formatDataHora, formatHora, formatMoney, formatNomeItemPedido } from "@/lib/format";
import type { PedidoAdmin } from "@/lib/types";

const metodoLabel: Record<string, string> = { pix: "Pix", debito: "Débito", credito: "Crédito" };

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
 * Só preto e branco, fonte grande e sem margens — o driver da Epson corta
 * o papel no fim da página. */
export function montarComandaHtml(pedido: PedidoAdmin, nomeLoja: string): string {
  const codigo = escaparHtml(pedido.id.slice(0, 8));
  const itens = pedido.itens
    .map((i) => {
      const nome = escaparHtml(formatNomeItemPedido(i.nome_produto_no_momento, i.tamanho_nome));
      const obs = i.observacoes ? `<div class="obs">OBS: ${escaparHtml(i.observacoes)}</div>` : "";
      return `<div class="item"><span>${i.quantidade}x ${nome}</span><span>${formatMoney(i.preco_no_momento * i.quantidade)}</span></div>${obs}`;
    })
    .join("");
  const previsao = pedido.pronto_estimado_em ? `<div>Pronto às ${formatHora(pedido.pronto_estimado_em)}</div>` : "";
  const pagamento = pedido.pagamento_metodo ? (metodoLabel[pedido.pagamento_metodo] ?? pedido.pagamento_metodo) : pedido.pagamento_gateway;

  return `<!doctype html>
<html lang="pt-BR"><head><meta charset="utf-8"><title>Pedido #${codigo}</title>
<style>
  @page { size: 80mm auto; margin: 0; }
  * { box-sizing: border-box; }
  body { width: 72mm; margin: 0 auto; padding: 4mm 0; font: 13px/1.35 "Courier New", monospace; color: #000; }
  .centro { text-align: center; }
  .loja { font-size: 15px; font-weight: bold; }
  .codigo { font-size: 30px; font-weight: bold; margin: 6px 0; }
  .linha { border-top: 1px dashed #000; margin: 8px 0; }
  .item { display: flex; justify-content: space-between; gap: 8px; font-weight: bold; }
  .obs { padding-left: 10px; font-size: 12px; }
  .total { display: flex; justify-content: space-between; font-size: 16px; font-weight: bold; }
</style></head>
<body>
  <div class="centro loja">${escaparHtml(nomeLoja)}</div>
  <div class="centro codigo">#${codigo}</div>
  <div class="centro">${formatDataHora(pedido.criado_em)}</div>
  <div class="linha"></div>
  <div>Cliente: <b>${escaparHtml(pedido.cliente_nome)}</b></div>
  ${previsao}
  <div class="linha"></div>
  ${itens}
  <div class="linha"></div>
  <div class="total"><span>TOTAL</span><span>${formatMoney(pedido.valor_total)}</span></div>
  <div>Pago via ${escaparHtml(pagamento)}</div>
  <div class="linha"></div>
  <div class="centro">Retirada no balcão</div>
</body></html>`;
}

/** Imprime a comanda num iframe invisível (sem abrir aba). O navegador mostra
 * a janela de impressão; pra imprimir direto, sem janela, abra o Chrome do
 * aparelho da loja com --kiosk-printing e deixe a Epson como impressora padrão. */
export function imprimirComanda(pedido: PedidoAdmin, nomeLoja: string): void {
  const iframe = document.createElement("iframe");
  iframe.setAttribute("aria-hidden", "true");
  iframe.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden";
  iframe.srcdoc = montarComandaHtml(pedido, nomeLoja);
  iframe.onload = () => {
    const janela = iframe.contentWindow;
    if (!janela) {
      iframe.remove();
      return;
    }
    janela.focus();
    janela.print();
    // remove depois que a caixa de impressão fecha (ou após um tempo, se o
    // navegador não avisar).
    janela.onafterprint = () => iframe.remove();
    setTimeout(() => iframe.remove(), 60_000);
  };
  document.body.appendChild(iframe);
}
