// Comanda em ESC/POS (bytes crus), pra imprimir direto via QZ Tray — sem
// abrir a janela de impressão do navegador. Mesmo conteúdo/opções da
// pré-visualização em HTML (ver comanda.ts), só que renderizado pra
// impressora térmica.
import { ROTULO_NA_ENTREGA, textoCobrar } from "@/lib/pagamento/na-entrega";
import ReceiptPrinterEncoder from "@point-of-sale/receipt-printer-encoder";
import { formatDataHora, formatHora, formatMoney, formatNomeItemPedido } from "@/lib/format";
import { CONFIG_PADRAO, type ConfigImpressao } from "@/lib/impressao/config";
import { codigoPedido } from "@/lib/pedidos/codigo";
import type { PedidoAdmin } from "@/lib/types";
import { ehEntregaPropria, formatarEndereco } from "@/lib/entrega/pedido";
import { textoCupom } from "@/lib/integracoes/cupom";

const metodoLabel: Record<string, string> = { ...ROTULO_NA_ENTREGA, pix: "Pix", debito: "Débito", credito: "Crédito", dinheiro: "Dinheiro", fiado: "Fiado", misto: "Dividido" };

// tira caracteres de controle: nome/observação vêm do cliente e não podem
// injetar comando na impressora.
const limpo = (t: string) => t.replace(/[\u0000-\u001f\u007f]/g, " ").trim();

function quebrar(texto: string, largura: number): string[] {
  const palavras = limpo(texto).split(/\s+/).filter(Boolean);
  const linhas: string[] = [];
  let atual = "";
  for (const p of palavras) {
    if (p.length > largura) {
      if (atual) linhas.push(atual);
      atual = "";
      for (let i = 0; i < p.length; i += largura) linhas.push(p.slice(i, i + largura));
      continue;
    }
    if (!atual) atual = p;
    else if (atual.length + 1 + p.length <= largura) atual += ` ${p}`;
    else {
      linhas.push(atual);
      atual = p;
    }
  }
  if (atual) linhas.push(atual);
  return linhas;
}

const doisLados = (esq: string, dir: string, colunas: number) => {
  const espaco = Math.max(1, colunas - esq.length - dir.length);
  return `${esq}${" ".repeat(espaco)}${dir}`;
};

// papel de 80mm cabe ~48 colunas na fonte A da Epson; 58mm cabe ~32.
export const colunasPorLargura = (largura: ConfigImpressao["largura"]): number => (largura === 58 ? 32 : 48);

function montarUmaVia(pedido: PedidoAdmin, nomeLoja: string, config: ConfigImpressao, e: ReturnType<typeof criarEncoder>) {
  const colunas = colunasPorLargura(config.largura);
  const traco = "-".repeat(colunas);
  const codigo = codigoPedido(pedido);
  const externo = pedido.origem === "ifood" || pedido.origem === "99food";
  const canal = pedido.origem === "99food" ? "99Food" : "iFood";
  const dados = pedido.origem_dados;
  const pagamento = externo
    ? (dados?.pagamento ?? canal)
    : pedido.pagamento_metodo
      ? (metodoLabel[pedido.pagamento_metodo] ?? pedido.pagamento_metodo)
      : pedido.pagamento_gateway;

  e.align("center").bold(true).line(limpo(nomeLoja).toUpperCase());
  e.size(2, 2).line(codigo).size(1, 1).bold(false);
  e.line(formatDataHora(pedido.criado_em));
  e.align("left").line(traco);
  for (const l of quebrar(`Cliente: ${pedido.cliente_nome}`, colunas)) e.line(l);
  if (config.mostrarTelefone && pedido.cliente_celular) e.line(`Tel: ${pedido.cliente_celular}`);
  if (pedido.canal === "whatsapp") e.bold(true).line("PEDIDO PELO WHATSAPP").bold(false);
  if (dados?.agendado_para) e.bold(true).line(`AGENDADO PARA ${formatDataHora(dados.agendado_para)}`).bold(false);
  if (externo) {
    if (pedido.sem_cobertura) for (const l of quebrar(`SEM COBERTURA: ${pedido.sem_cobertura.join(", ")}`, colunas)) e.bold(true).line(l).bold(false);
    if (pedido.estoque_pendente) for (const l of quebrar(`ESTOQUE PENDENTE: ${pedido.estoque_pendente.join(", ")}`, colunas)) e.bold(true).line(l).bold(false);
    if (pedido.origem_nome) for (const l of quebrar(`Conta: ${pedido.origem_nome} (${canal})`, colunas)) e.bold(true).line(l).bold(false);
    e.bold(true).line(dados?.tipo === "entrega" ? `ENTREGA (${canal})` : `RETIRADA (${canal})`).bold(false);
    if (dados?.tipo === "entrega" && dados.endereco) for (const l of quebrar(`End: ${dados.endereco}`, colunas)) e.line(l);
  }
  const propria = ehEntregaPropria(pedido) ? pedido.endereco_entrega : null;
  if (propria) {
    const km = pedido.distancia_km != null ? ` - ${Number(pedido.distancia_km).toFixed(1).replace(".", ",")} km` : "";
    e.bold(true).line(`ENTREGA${km}`).bold(false);
    for (const l of quebrar(`End: ${formatarEndereco(propria)}`, colunas)) e.line(l);
    if (propria.referencia) for (const l of quebrar(`Ref: ${propria.referencia}`, colunas)) e.line(l);
  }
  if (config.mostrarPrevisao && pedido.pronto_estimado_em) e.line(`Pronto às ${formatHora(pedido.pronto_estimado_em)}`);
  e.line(traco);
  const qtdItens = pedido.itens.reduce((s, i) => s + i.quantidade, 0);
  const valorItens = pedido.itens.reduce((s, i) => s + i.preco_no_momento * i.quantidade, 0);
  e.bold(true).line(`ITENS DO PEDIDO (${qtdItens})`).bold(false);
  for (const item of pedido.itens) {
    const nome = formatNomeItemPedido(item.nome_produto_no_momento, item.tamanho_nome);
    const linhas = quebrar(`${item.quantidade}x ${nome}`, colunas);
    linhas.forEach((l, i) => {
      if (i < linhas.length - 1) e.line(l);
      else e.bold(true).line(doisLados(l, formatMoney(item.preco_no_momento * item.quantidade), colunas)).bold(false);
    });
    for (const o of item.opcoes ?? []) {
      if (config.complementosDestacados) e.bold(true);
      for (const l of quebrar(`+ ${o.quantidade > 1 ? `${o.quantidade}x ` : ""}${o.nome}`, colunas - 2)) e.line(`  ${l}`);
      if (config.complementosDestacados) e.bold(false);
    }
    if (item.observacoes) for (const l of quebrar(`OBS: ${item.observacoes}`, colunas - 2)) e.line(`  ${l}`);
  }
  e.line(traco);
  e.line(doisLados("Valor dos itens", formatMoney(valorItens), colunas));
  if (propria && (pedido.taxa_entrega ?? 0) > 0) e.line(doisLados("Taxa de entrega", formatMoney(pedido.taxa_entrega ?? 0), colunas));
  if (Number(dados?.desconto?.valor ?? 0) > 0) e.line(doisLados("Desconto", `-${formatMoney(Number(dados!.desconto!.valor))}`, colunas));
  if (Number(pedido.cupom_desconto ?? 0) > 0) e.line(doisLados("Cupom", `-${formatMoney(Number(pedido.cupom_desconto))}`, colunas));
  if (externo && dados?.observacoes) for (const l of quebrar(`OBS: ${dados.observacoes}`, colunas)) e.line(l);
  if (pedido.observacao) for (const l of quebrar(`OBS DO PEDIDO: ${pedido.observacao}`, colunas)) e.bold(true).line(l).bold(false);
  if (externo && dados?.codigo_coleta) e.bold(true).line(`Cod. coleta: ${limpo(dados.codigo_coleta)}`).bold(false);
  if (externo && pedido.origem === "99food" && dados) {
    if (dados.pedido_externo) e.line(`ID 99Food: ${limpo(dados.pedido_externo)}`);
    if (dados.localizador) e.bold(true).line(`Localizador: ${limpo(dados.localizador)}`).bold(false);
    if (dados.codigo_retirada) e.bold(true).line(`Cod. de retirada: ${limpo(dados.codigo_retirada)}`).bold(false);
    if (dados.talheres != null) e.line(dados.talheres ? "Enviar talheres" : "Sem talheres");
    if ((dados.taxa_entrega ?? 0) > 0) e.line(doisLados("Taxa de entrega", formatMoney(dados.taxa_entrega ?? 0), colunas));
    if ((dados.taxa_servico ?? 0) > 0) e.line(doisLados("Taxa de servico", formatMoney(dados.taxa_servico ?? 0), colunas));
    if ((dados.taxa_pedido_minimo ?? 0) > 0) e.line(doisLados("Taxa pedido minimo", formatMoney(dados.taxa_pedido_minimo ?? 0), colunas));
    if ((dados.gorjeta ?? 0) > 0) e.line(doisLados("Gorjeta", formatMoney(dados.gorjeta ?? 0), colunas));
  }
  if (externo && dados?.documento) e.line(`CPF/CNPJ: ${limpo(dados.documento)}`);
  if (externo && dados?.cupom) for (const l of quebrar(textoCupom(dados.cupom), colunas)) e.line(l);
  e.line(traco);
  e.bold(true).line(doisLados("TOTAL", formatMoney(pedido.valor_total), colunas)).bold(false);
  if (pedido.recebimento_pendente) {
    e.bold(true);
    for (const l of quebrar(limpo(textoCobrar(pedido.valor_total, pedido.pagamento_metodo, pedido.troco_para, formatMoney)), colunas)) e.line(l);
    e.bold(false);
  } else e.line(externo ? pagamento : dados?.a_receber ? `RECEBER NA ENTREGA - ${pagamento}` : `Pago via ${pagamento}`);
  if (dados?.a_receber && Number(dados.troco ?? 0) > 0) e.line(`Levar troco: ${formatMoney(Number(dados.troco))}`);
  e.align("left");
}

function criarEncoder(colunas: number) {
  return new ReceiptPrinterEncoder({ language: "esc-pos", columns: colunas, codepageMapping: "epson" });
}

export function montarComandaEscPos(pedido: PedidoAdmin, nomeLoja: string, config: ConfigImpressao = CONFIG_PADRAO): Uint8Array {
  const colunas = colunasPorLargura(config.largura);
  const e = criarEncoder(colunas);
  e.initialize().codepage("auto");
  for (let i = 0; i < config.copias; i++) {
    montarUmaVia(pedido, nomeLoja, config, e);
    e.newline(3).cut("partial");
  }
  return e.encode();
}
