import { ROTULO_NA_ENTREGA, textoCobrar } from "@/lib/pagamento/na-entrega";
import { formatDataHora, formatHora, formatMoney, formatNomeItemPedido } from "@/lib/format";
import { CONFIG_PADRAO, lerConfigImpressaoAtual, lerImpressoraQz, slugAtual, type ConfigImpressao } from "@/lib/impressao/config";
import { montarComandaEscPos } from "@/lib/impressao/escpos";
import { imprimirQz } from "@/lib/impressao/qz";
import { codigoPedido } from "@/lib/pedidos/codigo";
import type { PedidoAdmin } from "@/lib/types";
import { ehEntregaPropria, formatarEndereco } from "@/lib/entrega/pedido";
import { textoCupom } from "@/lib/integracoes/cupom";

const metodoLabel: Record<string, string> = { ...ROTULO_NA_ENTREGA, pix: "Pix", debito: "Débito", credito: "Crédito", dinheiro: "Dinheiro", fiado: "Fiado", misto: "Dividido" };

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
export function montarComandaHtml(pedido: PedidoAdmin, nomeLoja: string, config: ConfigImpressao = CONFIG_PADRAO): string {
  const codigo = escaparHtml(codigoPedido(pedido));
  const qtdItens = pedido.itens.reduce((s, i) => s + i.quantidade, 0);
  const valorItens = pedido.itens.reduce((s, i) => s + i.preco_no_momento * i.quantidade, 0);
  const itens = pedido.itens
    .map((i) => {
      const nome = escaparHtml(formatNomeItemPedido(i.nome_produto_no_momento, i.tamanho_nome));
      const opcoes = (i.opcoes ?? [])
        .map((o) => `<div class="${config.complementosDestacados ? "obs-grande" : "obs"}">+ ${o.quantidade > 1 ? `${o.quantidade}x ` : ""}${escaparHtml(o.nome)}</div>`)
        .join("");
      const obs = i.observacoes ? `<div class="obs">OBS: ${escaparHtml(i.observacoes)}</div>` : "";
      return `<div class="item"><span>${i.quantidade}x ${nome}</span><span>${formatMoney(i.preco_no_momento * i.quantidade)}</span></div>${opcoes}${obs}`;
    })
    .join("");
  const previsao = config.mostrarPrevisao && pedido.pronto_estimado_em ? `<div>Pronto às ${formatHora(pedido.pronto_estimado_em)}</div>` : "";
  const externo = pedido.origem === "ifood" || pedido.origem === "99food";
  const canal = pedido.origem === "99food" ? "99Food" : "iFood";
  const dados = pedido.origem_dados;
  const pagamento = externo
    ? (dados?.pagamento ?? canal)
    : pedido.pagamento_metodo
      ? (metodoLabel[pedido.pagamento_metodo] ?? pedido.pagamento_metodo)
      : pedido.pagamento_gateway;
  // a cozinha pode montar pedidos de várias lojas: a conta de origem vai em destaque
  const agendado = dados?.agendado_para ? `<div><b>AGENDADO PARA ${formatDataHora(dados.agendado_para)}</b></div>` : "";
  const contaOrigem = externo && pedido.origem_nome ? `<div><b>Conta: ${escaparHtml(pedido.origem_nome)} (${canal})</b></div>` : "";
  const pendenteEstoque = pedido.estoque_pendente ? `<div><b>ESTOQUE PENDENTE: ${escaparHtml(pedido.estoque_pendente.join(", "))}</b></div>` : "";
  const descoberto = pedido.sem_cobertura ? `<div><b>SEM COBERTURA: ${escaparHtml(pedido.sem_cobertura.join(", "))}</b></div>` : "";
  const tipoEntrega = agendado + descoberto + pendenteEstoque + contaOrigem + (pedido.canal === "whatsapp" ? "<div><b>PEDIDO PELO WHATSAPP</b></div>" : "") + (externo && dados?.tipo === "entrega" ? `<div><b>ENTREGA (${canal})</b></div>` : externo ? `<div><b>RETIRADA (${canal})</b></div>` : "");
  const endereco = externo && dados?.tipo === "entrega" && dados.endereco ? `<div>End: ${escaparHtml(dados.endereco)}</div>` : "";
  const propria = ehEntregaPropria(pedido) && pedido.endereco_entrega;
  const blocoEntrega = propria
    ? `<div><b>ENTREGA${pedido.distancia_km != null ? ` · ${Number(pedido.distancia_km).toFixed(1).replace(".", ",")} km` : ""}</b></div>` +
      `<div>End: ${escaparHtml(formatarEndereco(pedido.endereco_entrega!))}</div>` +
      (pedido.endereco_entrega!.referencia ? `<div>Ref: ${escaparHtml(pedido.endereco_entrega!.referencia)}</div>` : "")
    : "";
  const linhaTaxa = propria && (pedido.taxa_entrega ?? 0) > 0 ? `<div class="item"><span>Taxa de entrega</span><span>${formatMoney(pedido.taxa_entrega ?? 0)}</span></div>` : "";
  const obsPedido = [
    Number(dados?.desconto?.valor ?? 0) > 0 ? `<div class="item"><span>Desconto</span><span>-${formatMoney(Number(dados!.desconto!.valor))}</span></div>` : "",
    Number(pedido.cupom_desconto ?? 0) > 0 ? `<div class="item"><span>Cupom</span><span>-${formatMoney(Number(pedido.cupom_desconto))}</span></div>` : "",
    externo && dados?.observacoes ? `<div>OBS: ${escaparHtml(dados.observacoes)}</div>` : "",
    pedido.observacao ? `<div class="obs">OBS DO PEDIDO: ${escaparHtml(pedido.observacao)}</div>` : "",
    externo && dados?.codigo_coleta ? `<div><b>Cód. coleta: ${escaparHtml(dados.codigo_coleta)}</b></div>` : "",
    externo && pedido.origem === "99food" && dados?.pedido_externo ? `<div>ID 99Food: ${escaparHtml(dados.pedido_externo)}</div>` : "",
    externo && dados?.localizador ? `<div><b>Localizador: ${escaparHtml(dados.localizador)}</b></div>` : "",
    externo && dados?.codigo_retirada ? `<div><b>Código de retirada: ${escaparHtml(dados.codigo_retirada)}</b></div>` : "",
    externo && dados?.talheres != null ? `<div>${dados.talheres ? "Enviar talheres" : "Sem talheres"}</div>` : "",
    externo && pedido.origem === "99food" && (dados?.taxa_entrega ?? 0) > 0 ? `<div class="item"><span>Taxa de entrega</span><span>${formatMoney(dados?.taxa_entrega ?? 0)}</span></div>` : "",
    externo && pedido.origem === "99food" && (dados?.taxa_servico ?? 0) > 0 ? `<div class="item"><span>Taxa de serviço</span><span>${formatMoney(dados?.taxa_servico ?? 0)}</span></div>` : "",
    externo && (dados?.taxa_pedido_minimo ?? 0) > 0 ? `<div class="item"><span>Taxa de pedido mínimo</span><span>${formatMoney(dados?.taxa_pedido_minimo ?? 0)}</span></div>` : "",
    externo && (dados?.gorjeta ?? 0) > 0 ? `<div class="item"><span>Gorjeta</span><span>${formatMoney(dados?.gorjeta ?? 0)}</span></div>` : "",
    externo && dados?.documento ? `<div>CPF/CNPJ: ${escaparHtml(dados.documento)}</div>` : "",
    externo && dados?.cupom ? `<div>${escaparHtml(textoCupom(dados.cupom))}</div>` : "",
  ].join("");

  const corpo = `  <div class="centro loja">${escaparHtml(nomeLoja)}</div>
  <div class="centro codigo">${codigo}</div>
  <div class="centro">${formatDataHora(pedido.criado_em)}</div>
  <div class="linha"></div>
  <div>Cliente: <b>${escaparHtml(pedido.cliente_nome)}</b></div>
  ${config.mostrarTelefone && pedido.cliente_celular ? `<div>Tel: ${escaparHtml(pedido.cliente_celular)}</div>` : ""}
  ${tipoEntrega}${endereco}${blocoEntrega}
  ${previsao}
  <div class="linha"></div>
  <div class="secao">ITENS DO PEDIDO (${qtdItens})</div>
  ${itens}
  <div class="linha"></div>
  <div class="item"><span>Valor dos itens</span><span>${formatMoney(valorItens)}</span></div>
  ${linhaTaxa}
  ${obsPedido}
  <div class="linha"></div>
  <div class="total"><span>TOTAL</span><span>${formatMoney(pedido.valor_total)}</span></div>
  <div>${pedido.recebimento_pendente ? `<b>${escaparHtml(textoCobrar(pedido.valor_total, pedido.pagamento_metodo, pedido.troco_para, formatMoney))}</b>` : ""}</div>
  <div>${pedido.recebimento_pendente ? "" : externo ? "" : dados?.a_receber ? "<b>RECEBER NA ENTREGA</b> · " : "Pago via "}${pedido.recebimento_pendente ? "" : escaparHtml(pagamento)}</div>${dados?.a_receber && Number(dados.troco ?? 0) > 0 ? `<div><b>Levar troco: ${formatMoney(Number(dados.troco))}</b></div>` : ""}`;

  return `<!doctype html>
<html lang="pt-BR"><head><meta charset="utf-8"><title>Pedido ${codigo}</title>
<style>
  @page { size: ${config.largura}mm auto; margin: 0; }
  * { box-sizing: border-box; }
  body { width: ${config.largura === 58 ? 50 : 72}mm; margin: 0 auto; padding: 4mm 0; font: 13px/1.35 "Courier New", monospace; color: #000; }
  .centro { text-align: center; }
  .loja { font-size: 15px; font-weight: bold; }
  .codigo { font-size: 30px; font-weight: bold; margin: 6px 0; }
  .linha { border-top: 1px dashed #000; margin: 8px 0; }
  .secao { font-size: 12px; font-weight: bold; letter-spacing: 0.5px; margin-bottom: 4px; }
  .item { display: flex; justify-content: space-between; gap: 8px; font-weight: bold; }
  .item > span:first-child { min-width: 0; }
  .item > span:last-child { white-space: nowrap; flex-shrink: 0; }
  .obs { padding-left: 10px; font-size: 12px; }
  .obs-grande { padding-left: 10px; font-size: 13px; font-weight: bold; }
  .total { display: flex; justify-content: space-between; gap: 8px; font-size: 16px; font-weight: bold; }
  .total > span:last-child { white-space: nowrap; flex-shrink: 0; }
</style></head>
<body>
${Array.from({ length: config.copias }, () => corpo).join('<div style="break-after:page"></div>')}
</body></html>`;
}

/** Imprime a comanda. Se este aparelho tiver uma impressora QZ Tray
 * configurada (Gestão > Impressão), imprime direto nela, sem janela nenhuma.
 * Sem QZ configurado (ou se a impressão via QZ falhar), cai pro modo antigo:
 * iframe invisível + janela de impressão do navegador — pra imprimir direto
 * assim, sem essa janela, abra o Chrome do aparelho com --kiosk-printing e
 * deixe a Epson como impressora padrão. */
export async function imprimirComanda(pedido: PedidoAdmin, nomeLoja: string, configManual?: ConfigImpressao): Promise<void> {
  const config = configManual ?? lerConfigImpressaoAtual();
  const slug = slugAtual();
  const impressoraQz = slug ? lerImpressoraQz(slug) : "";

  if (impressoraQz) {
    try {
      await imprimirQz(impressoraQz, montarComandaEscPos(pedido, nomeLoja, config));
      return;
    } catch (e) {
      console.error("Impressão via QZ Tray falhou, caindo pro modo navegador:", e);
    }
  }

  imprimirComandaNoNavegador(pedido, nomeLoja, config);
}

function imprimirComandaNoNavegador(pedido: PedidoAdmin, nomeLoja: string, config: ConfigImpressao): void {
  const iframe = document.createElement("iframe");
  iframe.setAttribute("aria-hidden", "true");
  iframe.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden";
  iframe.srcdoc = montarComandaHtml(pedido, nomeLoja, config);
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
