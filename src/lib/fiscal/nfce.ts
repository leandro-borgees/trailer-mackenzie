// Monta o corpo da NFC-e (POST /v2/nfce do Focus) a partir de um pedido.
// Só venda sem entrega: NFC-e em domicílio exige CPF e endereço completo do cliente, que o pedido não tem.
// Pix vai como 99 "Outros" com descrição. A CONFERIR em homologação.
import { resolverItemFiscal, type DadosFiscaisProduto, type PadraoFiscal } from "./produto";

export type ItemNota = {
  nome: string;
  quantidade: number;
  precoUnitario: number; // já com adicionais e promoção
  produto: ({ id: string } & DadosFiscaisProduto) | null;
};
export type Pagamento = { forma: string; valor: number; maquininha?: boolean };
export type EntradaNfce = {
  cnpjEmitente: string;
  agora: Date;
  itens: ItemNota[];
  padrao: PadraoFiscal;
  pagamentos: Pagamento[];
  total: number; // cobrado do cliente
  documentoConsumidor?: string | null; // CPF ou CNPJ, opcional
};
export type ResultadoPayload = { ok: true; payload: Record<string, unknown> } | { ok: false; erros: string[] };

const CODIGO: Record<string, string> = { dinheiro: "01", credito: "03", debito: "04", fiado: "05", pix: "99", debito_entrega: "04", credito_entrega: "03", va_alelo: "10", va_pluxee: "10", vr_alelo: "11", vr_pluxee: "11" };
const centavos = (v: number) => Math.round(v * 100);

/** Divide o desconto (em centavos) na proporção dos pesos; o resto vai para o item mais caro. */
function ratear(valor: number, pesos: number[]): number[] {
  const soma = pesos.reduce((a, b) => a + b, 0);
  const partes = pesos.map((p) => Math.floor((valor * p) / (soma || 1)));
  partes[pesos.indexOf(Math.max(...pesos))] += valor - partes.reduce((a, b) => a + b, 0);
  return partes;
}

// O Focus exige data_emissao com até 5 minutos de diferença da hora atual.
export const dataEmissaoIso = (agora: Date) => new Date(agora.getTime() - 3 * 3_600_000).toISOString().slice(0, 19) + "-03:00";

export function montarPayloadNfce(e: EntradaNfce): ResultadoPayload {
  const erros: string[] = [];
  if (e.itens.length === 0) erros.push("O pedido não tem itens.");

  const brutos: number[] = [];
  const items = e.itens.map((it, i) => {
    if (!it.produto) {
      erros.push(`${it.nome}: item sem produto cadastrado.`);
      return {};
    }
    const { item, faltando } = resolverItemFiscal(it.produto, e.padrao);
    if (!item) {
      erros.push(`${it.nome}: falta ${faltando.join(", ")}.`);
      return {};
    }
    const bruto = centavos(it.precoUnitario) * it.quantidade;
    brutos.push(bruto);
    return {
      numero_item: String(i + 1),
      codigo_ncm: item.ncm,
      codigo_produto: it.produto.id,
      descricao: it.nome.slice(0, 120),
      quantidade_comercial: it.quantidade,
      quantidade_tributavel: it.quantidade,
      cfop: item.cfop,
      valor_unitario_comercial: centavos(it.precoUnitario) / 100,
      valor_unitario_tributavel: centavos(it.precoUnitario) / 100,
      valor_bruto: bruto / 100,
      unidade_comercial: item.unidade,
      unidade_tributavel: item.unidade,
      icms_origem: item.origem,
      icms_situacao_tributaria: item.situacaoTributaria,
      ...(item.pisSituacao ? { pis_situacao_tributaria: item.pisSituacao } : {}),
      ...(item.cofinsSituacao ? { cofins_situacao_tributaria: item.cofinsSituacao } : {}),
      ...(item.cest ? { cest: item.cest } : {}),
    } as Record<string, unknown>;
  });

  const total = centavos(e.total);
  const soma = brutos.reduce((a, b) => a + b, 0);
  const desconto = soma - total; // cupom
  const pagamentos = e.pagamentos.map((p) => ({ codigo: CODIGO[p.forma], valor: centavos(p.valor), maquininha: p.maquininha }));
  if (pagamentos.length === 0 || pagamentos.some((p) => !p.codigo || p.valor <= 0)) erros.push("Forma de pagamento do pedido não reconhecida.");
  else if (pagamentos.reduce((a, p) => a + p.valor, 0) !== total) erros.push("Os pagamentos não fecham com o total do pedido.");
  if (erros.length === 0 && (desconto < 0 || total <= 0)) erros.push("O total do pedido não bate com a soma dos itens.");
  if (erros.length > 0) return { ok: false, erros };

  const descontos = ratear(desconto, brutos);
  items.forEach((item, i) => {
    if (descontos[i] > 0) item.valor_desconto = descontos[i] / 100;
  });

  const payload: Record<string, unknown> = {
    cnpj_emitente: e.cnpjEmitente,
    data_emissao: dataEmissaoIso(e.agora),
    presenca_comprador: "1",
    modalidade_frete: "9",
    local_destino: "1",
    natureza_operacao: "VENDA AO CONSUMIDOR",
    items,
    formas_pagamento: pagamentos.map((p) => ({
      forma_pagamento: p.codigo,
      valor_pagamento: p.valor / 100,
      ...(p.codigo === "99" ? { descricao_pagamento: "Pix" } : {}),
      // cartão na maquininha: não integrado ao sistema
      ...(p.maquininha && (p.codigo === "03" || p.codigo === "04") ? { tipo_integracao: "2" } : {}),
    })),
  };
  const doc = e.documentoConsumidor?.replace(/\D/g, "");
  if (doc?.length === 11) payload.cpf_destinatario = doc;
  else if (doc?.length === 14) payload.cnpj_destinatario = doc;
  return { ok: true, payload };
}
