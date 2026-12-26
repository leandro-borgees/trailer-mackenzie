// Cupom da NFC-e (DANFE) em ESC/POS. Os dados vêm da nota AUTORIZADA (consulta completa no
// emissor), nunca do pedido ou do cadastro de agora, que podem ter mudado depois.
import ReceiptPrinterEncoder from "@point-of-sale/receipt-printer-encoder";
import { formatDataHora, formatMoney } from "@/lib/format";

export interface DadosCupom {
  emitente: { nome: string; cnpj: string; endereco: string };
  itens: { codigo: string; descricao: string; quantidade: number; unidade: string; unitario: number; total: number }[];
  total: number;
  desconto: number;
  pagamentos: { forma: string; valor: number }[];
  troco: number;
  documento: string | null;
  numero: string;
  serie: string;
  emissao: string;
  chave: string;
  protocolo: string | null;
  autorizadaEm: string | null;
  urlConsulta: string;
  qrcode: string;
  homologacao: boolean;
}

type Registro = Record<string, unknown>;
const registro = (v: unknown): Registro => (v && typeof v === "object" ? (v as Registro) : {});
// tira caracteres de controle: nomes podem vir do cliente e não podem injetar comando na impressora
const texto = (v: unknown) => (typeof v === "string" || typeof v === "number" ? String(v).replace(/[\u0000-\u001f\u007f]/g, " ").trim() : "");
const numero = (v: unknown) => Number(v) || 0;
const lista = (v: unknown) => (Array.isArray(v) ? v.map(registro) : []);
const FORMAS: Record<string, string> = { "01": "Dinheiro", "03": "Cartão de crédito", "04": "Cartão de débito", "05": "Crédito loja", "17": "Pix", "99": "Outros" };

/** Lê a consulta completa da NFC-e. Devolve null se faltar algo obrigatório no cupom. */
export function lerCupom(corpo: unknown, homologacao: boolean): DadosCupom | null {
  const c = registro(corpo);
  const r = registro(c.requisicao_nota_fiscal);
  const p = registro(c.protocolo_nota_fiscal);
  // o status do banco pode estar velho: nota cancelada no emissor não sai como válida
  if (c.status !== "autorizado") return null;
  const itens = lista(r.itens ?? r.items).map((i) => ({
    codigo: texto(i.codigo_produto),
    descricao: texto(i.descricao),
    quantidade: numero(i.quantidade_comercial),
    unidade: texto(i.unidade_comercial),
    unitario: numero(i.valor_unitario_comercial),
    total: numero(i.valor_bruto),
  }));
  const chave = texto(c.chave_nfe ?? r.chave_nfe).replace(/\D/g, "");
  const qrcode = texto(c.qrcode_url);
  const urlConsulta = texto(c.url_consulta_nf);
  const cnpj = texto(r.cnpj_emitente);
  const cupom: DadosCupom = {
    emitente: {
      nome: texto(r.nome_emitente) || texto(r.nome_fantasia_emitente),
      cnpj,
      endereco: [r.logradouro_emitente, r.numero_emitente, r.bairro_emitente, r.municipio_emitente, r.uf_emitente].map(texto).filter(Boolean).join(", "),
    },
    itens,
    total: numero(r.valor_total),
    desconto: numero(r.valor_desconto),
    pagamentos: lista(r.formas_pagamento).map((f) => {
      const codigo = texto(f.forma_pagamento).padStart(2, "0");
      return { forma: texto(f.descricao_pagamento) || FORMAS[codigo] || "Outros", valor: numero(f.valor_pagamento) };
    }),
    troco: numero(r.valor_troco),
    documento: texto(r.cpf_destinatario) || texto(r.cnpj_destinatario) || null,
    numero: texto(c.numero ?? r.numero),
    serie: texto(c.serie ?? r.serie),
    emissao: texto(r.data_emissao),
    chave,
    protocolo: texto(p.numero_protocolo ?? c.numero_protocolo) || null,
    autorizadaEm: texto(p.data_recebimento) || null,
    urlConsulta,
    qrcode,
    homologacao,
  };
  const { emitente, numero: n, serie, emissao, protocolo, pagamentos, total } = cupom;
  // cupom fiscal com campo faltando não sai: melhor mandar abrir o do emissor
  const completo = itens.length > 0 && chave.length === 44 && qrcode && urlConsulta && cnpj && emitente.nome && n && serie && emissao && protocolo && pagamentos.length > 0 && total > 0;
  return completo ? cupom : null;
}

export function montarCupomEscPos(d: DadosCupom, largura: 58 | 80 = 80): Uint8Array {
  const colunas = largura === 58 ? 32 : 48;
  const e = new ReceiptPrinterEncoder({ language: "esc-pos", columns: colunas, codepageMapping: "epson" });
  const traco = "-".repeat(colunas);
  const escrever = (t: string) => {
    for (let resto = t; resto; ) {
      let corte = resto.length <= colunas ? resto.length : resto.lastIndexOf(" ", colunas);
      if (corte <= 0) corte = colunas;
      e.line(resto.slice(0, corte).trimEnd());
      resto = resto.slice(corte).trimStart();
    }
  };
  const lados = (esq: string, dir: string) => escrever(`${esq}${" ".repeat(Math.max(1, colunas - esq.length - dir.length))}${dir}`);
  const aviso = () => {
    if (!d.homologacao) return;
    e.bold(true);
    escrever("EMITIDA EM AMBIENTE DE HOMOLOGAÇÃO - SEM VALOR FISCAL");
    e.bold(false);
  };

  e.initialize().codepage("auto").align("center").bold(true);
  escrever(d.emitente.nome);
  e.bold(false);
  escrever(`CNPJ ${d.emitente.cnpj}`);
  escrever(d.emitente.endereco);
  e.line(traco);
  escrever("Documento Auxiliar da Nota Fiscal de Consumidor Eletrônica");
  aviso();
  e.align("left").line(traco);
  for (const i of d.itens) {
    escrever(`${i.codigo ? `${i.codigo.slice(0, 8)} ` : ""}${i.descricao}`);
    lados(`  ${i.quantidade.toLocaleString("pt-BR")} ${i.unidade} x ${formatMoney(i.unitario)}`, formatMoney(i.total));
  }
  e.line(traco);
  lados("Qtde. total de itens", String(d.itens.length));
  lados("Valor total", formatMoney(d.total + d.desconto));
  if (d.desconto > 0) lados("Desconto", `-${formatMoney(d.desconto)}`);
  e.bold(true);
  lados("VALOR A PAGAR", formatMoney(d.total));
  e.bold(false);
  for (const p of d.pagamentos) lados(p.forma, formatMoney(p.valor));
  if (d.troco > 0) lados("Troco", formatMoney(d.troco));
  e.line(traco).align("center");
  escrever("Consulte pela Chave de Acesso em");
  escrever(d.urlConsulta);
  escrever((d.chave.match(/.{4}/g) ?? []).join(" "));
  e.line(traco);
  escrever(d.documento ? `CONSUMIDOR - ${d.documento.length > 11 ? "CNPJ" : "CPF"} ${d.documento}` : "CONSUMIDOR NÃO IDENTIFICADO");
  escrever(`NFC-e nº ${d.numero}  Série ${d.serie}`);
  if (d.emissao) escrever(`Emissão ${formatDataHora(d.emissao)} - Via consumidor`);
  if (d.protocolo) escrever(`Protocolo de autorização ${d.protocolo}`);
  if (d.autorizadaEm) escrever(`Data de autorização ${formatDataHora(d.autorizadaEm)}`);
  e.qrcode(d.qrcode, { model: 2, size: largura === 58 ? 4 : 6, errorlevel: "m" });
  aviso();
  e.align("left").newline(3).cut("partial");
  return e.encode();
}
