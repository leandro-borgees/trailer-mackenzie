// Fonte única da comanda: monta a lista de linhas (texto + alinhamento/negrito/
// tamanho) a partir do pedido. `escpos.ts` manda essas linhas pra impressora
// térmica; `comanda.ts` desenha as MESMAS linhas em HTML monoespaçado pra
// prévia/impressão pelo navegador. Antes eram dois códigos escritos à mão,
// que podiam ficar diferentes um do outro (e o HTML nem usava coluna fixa,
// por isso o nome de um item podia quebrar numa largura diferente da
// térmica, sem recuo, parecendo um item novo solto).
import { ROTULO_NA_ENTREGA } from "@/lib/pagamento/na-entrega";
import { formatDataHora, formatHora, formatMoney, formatNomeItemPedido } from "@/lib/format";
import type { ConfigImpressao } from "@/lib/impressao/config";
import { codigoPedido } from "@/lib/pedidos/codigo";
import type { PedidoAdmin } from "@/lib/types";
import { ehEntregaPropria } from "@/lib/entrega/pedido";
import { textoCupom } from "@/lib/integracoes/cupom";
import type { LinhaComanda } from "@/lib/impressao/linha-comanda";

const metodoLabel: Record<string, string> = { ...ROTULO_NA_ENTREGA, pix: "Pix", debito: "Débito", credito: "Crédito", dinheiro: "Dinheiro", fiado: "Fiado", misto: "Dividido" };

// papel de 80mm cabe ~48 colunas na fonte A da Epson; 58mm cabe ~32.
export const colunasPorLargura = (largura: ConfigImpressao["largura"]): number => (largura === 58 ? 32 : 48);

/** Colunas automáticas: pela largura do papel, e já na metade pro tamanho de fonte "grande" — a
 * térmica desenha cada caractere com o dobro da largura nesse modo (`escpos.ts`), então só cabe
 * metade dos caracteres por linha pra não passar da borda do papel. */
export const colunasAutomaticas = (config: Pick<ConfigImpressao, "largura" | "tamanhoFonte">): number => {
  const base = colunasPorLargura(config.largura);
  return config.tamanhoFonte === "grande" ? Math.round(base / 2) : base;
};

/** Colunas que valem pra essa impressão: o que o lojista ajustou na mão (`config.colunas`), ou o
 * automático (ver `colunasAutomaticas`). Único lugar que decide isso — ESC/POS e HTML usam a mesma
 * conta, por isso prévia na tela e papel nunca ficam desencontrados. */
export const colunasEfetivas = (config: ConfigImpressao): number => config.colunas ?? colunasAutomaticas(config);

// tira caracteres de controle: nome/observação vêm do cliente e não podem
// injetar comando na impressora nem quebrar o HTML.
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

const cepComHifen = (cep: string) => (/^\d{8}$/.test(cep) ? `${cep.slice(0, 5)}-${cep.slice(5)}` : cep);

export function construirLinhasComanda(pedido: PedidoAdmin, nomeLoja: string, config: ConfigImpressao, colunas: number): LinhaComanda[] {
  const linhas: LinhaComanda[] = [];
  const add = (texto: string, opts: Omit<LinhaComanda, "texto"> = {}) => linhas.push({ texto, ...opts });
  // Linha em branco: a notinha do iFood é "arejada" (bastante espaço entre os blocos, não só
  // tracinho) — usada nos mesmos lugares que ela, intercalada com os separadores já existentes.
  const branco = () => add("");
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
  const propria = ehEntregaPropria(pedido) ? pedido.endereco_entrega : null;
  const tipoEntregaLabel = externo ? (dados?.tipo === "entrega" ? "Entrega" : "Retirada") : propria ? "Entrega Própria" : "Retirada";

  // Cabeçalho igual ao da notinha do iFood: marca, nome da loja, tracinho,
  // "Pedido: nnnn", tipo de entrega, data/horário, tracinho.
  branco();
  branco();
  branco();
  branco();
  add("TeiFood", { alinhamento: "center" });
  add(limpo(nomeLoja).toUpperCase(), { alinhamento: "center", negrito: true });
  add(traco);
  add(`Pedido: ${codigo}`, { alinhamento: "center" });
  add(tipoEntregaLabel, { alinhamento: "center" });
  add(formatDataHora(pedido.criado_em), { alinhamento: "center" });
  add(traco);
  for (const l of quebrar(`Cliente: ${pedido.cliente_nome}`, colunas)) add(l);
  if (config.mostrarTelefone && pedido.cliente_celular) add(`Tel: ${pedido.cliente_celular}`);
  if (pedido.canal === "whatsapp") add("PEDIDO PELO WHATSAPP", { negrito: true });
  if (dados?.agendado_para) add(`AGENDADO PARA ${formatDataHora(dados.agendado_para)}`, { negrito: true });
  if (externo) {
    if (pedido.sem_cobertura) for (const l of quebrar(`SEM COBERTURA: ${pedido.sem_cobertura.join(", ")}`, colunas)) add(l, { negrito: true });
    if (pedido.estoque_pendente) for (const l of quebrar(`ESTOQUE PENDENTE: ${pedido.estoque_pendente.join(", ")}`, colunas)) add(l, { negrito: true });
    if (pedido.origem_nome) for (const l of quebrar(`Conta: ${pedido.origem_nome} (${canal})`, colunas)) add(l, { negrito: true });
    add(dados?.tipo === "entrega" ? `ENTREGA (${canal})` : `RETIRADA (${canal})`, { negrito: true });
    if (dados?.tipo === "entrega" && dados.endereco) for (const l of quebrar(`End: ${dados.endereco}`, colunas)) add(l);
  }
  if (propria) {
    const km = pedido.distancia_km != null ? ` - ${Number(pedido.distancia_km).toFixed(1).replace(".", ",")} km` : "";
    add(`ENTREGA${km}`, { negrito: true });
    // Endereço em linhas separadas (rua/complemento/bairro/cidade), igual à
    // notinha de expedição do iFood — antes ia tudo numa linha só.
    const rua = [propria.logradouro, propria.numero].filter(Boolean).join(", ");
    for (const l of quebrar(`End: ${rua}`, colunas)) add(l);
    if (propria.complemento) for (const l of quebrar(`Compl: ${propria.complemento}`, colunas)) add(l);
    if (propria.bairro) for (const l of quebrar(`Bairro: ${propria.bairro}`, colunas)) add(l);
    for (const l of quebrar(`Cidade: ${propria.cidade}/${propria.uf} - CEP ${cepComHifen(propria.cep)}`, colunas)) add(l);
    if (propria.referencia) for (const l of quebrar(`Ref: ${propria.referencia}`, colunas)) add(l);
  }
  if (config.mostrarPrevisao && pedido.pronto_estimado_em) add(`Pronto às ${formatHora(pedido.pronto_estimado_em)}`);
  branco();
  add(traco);

  const qtdItens = pedido.itens.reduce((s, i) => s + i.quantidade, 0);
  const valorItens = pedido.itens.reduce((s, i) => s + i.preco_no_momento * i.quantidade, 0);
  add(`ITENS DO PEDIDO (${qtdItens})`, { negrito: true });
  for (const item of pedido.itens) {
    const nome = formatNomeItemPedido(item.nome_produto_no_momento, item.tamanho_nome);
    const linhasNome = quebrar(`${item.quantidade}x ${nome}`, colunas);
    linhasNome.forEach((l, i) => {
      // Recuo nas linhas de continuação (quando o nome não cabe numa linha só):
      // sem isso a continuação ficava solta na coluna 0, parecendo um item novo.
      const texto = i === 0 ? l : `  ${l}`;
      if (i < linhasNome.length - 1) add(texto);
      else add(doisLados(texto, formatMoney(item.preco_no_momento * item.quantidade), colunas), { negrito: true });
    });
    for (const o of item.opcoes ?? []) {
      const destacado = config.complementosDestacados;
      for (const l of quebrar(`+ ${o.quantidade > 1 ? `${o.quantidade}x ` : ""}${o.nome}`, colunas - 2)) add(`  ${l}`, destacado ? { negrito: true } : {});
    }
    if (item.observacoes) for (const l of quebrar(`OBS: ${item.observacoes}`, colunas - 2)) add(`  ${l}`);
  }
  add(traco);
  branco();
  add(doisLados("Valor dos itens", formatMoney(valorItens), colunas));
  if (propria && (pedido.taxa_entrega ?? 0) > 0) add(doisLados("Taxa de entrega", formatMoney(pedido.taxa_entrega ?? 0), colunas));
  if (Number(dados?.desconto?.valor ?? 0) > 0) add(doisLados("Desconto", `-${formatMoney(Number(dados!.desconto!.valor))}`, colunas));
  if (Number(pedido.cupom_desconto ?? 0) > 0) add(doisLados("Cupom", `-${formatMoney(Number(pedido.cupom_desconto))}`, colunas));
  if (externo && dados?.observacoes) for (const l of quebrar(`OBS: ${dados.observacoes}`, colunas)) add(l);
  if (pedido.observacao) for (const l of quebrar(`OBS DO PEDIDO: ${pedido.observacao}`, colunas)) add(l, { negrito: true });
  if (externo && dados?.codigo_coleta) add(`Cod. coleta: ${limpo(dados.codigo_coleta)}`, { negrito: true });
  // Taxas do pedido de fora: o iFood também manda taxa de entrega/serviço (não só o
  // 99Food) — antes só saía pro 99Food, mesmo quando o iFood tinha o dado.
  if (externo && dados) {
    if ((dados.taxa_entrega ?? 0) > 0) add(doisLados("Taxa de entrega", formatMoney(dados.taxa_entrega ?? 0), colunas));
    if ((dados.taxa_servico ?? 0) > 0) add(doisLados("Taxa de serviço", formatMoney(dados.taxa_servico ?? 0), colunas));
    if ((dados.taxa_pedido_minimo ?? 0) > 0) add(doisLados("Taxa pedido mínimo", formatMoney(dados.taxa_pedido_minimo ?? 0), colunas));
    if ((dados.gorjeta ?? 0) > 0) add(doisLados("Gorjeta", formatMoney(dados.gorjeta ?? 0), colunas));
  }
  if (externo && pedido.origem === "99food" && dados) {
    if (dados.pedido_externo) add(`ID 99Food: ${limpo(dados.pedido_externo)}`);
    if (dados.localizador) add(`Localizador: ${limpo(dados.localizador)}`, { negrito: true });
    if (dados.codigo_retirada) add(`Cod. de retirada: ${limpo(dados.codigo_retirada)}`, { negrito: true });
    if (dados.talheres != null) add(dados.talheres ? "Enviar talheres" : "Sem talheres");
  }
  if (externo && dados?.documento) add(`CPF/CNPJ: ${limpo(dados.documento)}`);
  if (externo && dados?.cupom) for (const l of quebrar(textoCupom(dados.cupom), colunas)) add(l);
  branco();
  add(traco);
  add(doisLados("TOTAL", formatMoney(pedido.valor_total), colunas), { negrito: true });
  add(traco);
  // Pagamento: só se está pago (ou não) e a forma — nada técnico (sem "Cobrar do
  // cliente", sem "COBRAR R$..."), sem negrito, com espaço pra dar altura (pedido
  // do dono, comparando com a notinha do iFood).
  const pendente = pedido.recebimento_pendente || !!dados?.a_receber;
  branco();
  add(`* ${pendente ? "Pagamento pendente" : "Pagamento realizado"} *`, { alinhamento: "center" });
  branco();
  add(String(pagamento), { alinhamento: "center" });
  const trocoPara = pedido.recebimento_pendente ? Number(pedido.troco_para ?? 0) : Number(dados?.troco ?? 0);
  if (pendente && trocoPara > 0) {
    branco();
    add(`Troco para ${formatMoney(trocoPara)}`, { alinhamento: "center" });
  }
  branco();

  return linhas;
}
