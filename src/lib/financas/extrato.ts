// CSV padronizado da MesaViva para extratos (marketplace, gateway ou banco). Puro: o servidor roda este mesmo parser
// na prévia e na confirmação; nunca aceita linhas já normalizadas pelo navegador.
//
// Formato (UTF-8, separador ";", primeira linha = cabeçalho, nomes sem acento, ordem livre):
//   data        obrigatória  dd/mm/aaaa ou aaaa-mm-dd. Data do lançamento (o dia que o dinheiro se moveu).
//   tipo        obrigatória  previsto | repasse | taxa | estorno | ajuste
//   valor       obrigatória  reais com vírgula ou ponto ("1.234,56", "1234.56"); "R$" é ignorado. Até 2 casas.
//   sentido     opcional     credito | debito. Sem ele: repasse e previsto = crédito; taxa e estorno = débito;
//                            ajuste exige "sentido" ou valor com sinal (-10,00). Valor com sinal e sentido que se contradizem = erro.
//   descricao   opcional     texto livre (até 200 caracteres)
//   id_externo  opcional     identificador estável do provedor (id da linha no extrato). Evita duplicidade com segurança.
//   repasse     opcional     chave que agrupa as linhas do mesmo repasse (ex.: número do repasse)
//   pedido      opcional     referência do pedido (id, código curto, referência do gateway ou id do iFood)
//   previsto_para opcional   data prevista do repasse, mesmo formato de "data"
//
// "previsto" = quanto o canal diz que vai pagar (líquido). "repasse" = dinheiro que chegou. taxa/estorno/ajuste somam (com sinal)
// ao que chegou. Se o repasse já vem líquido, não envie as taxas dele de novo.

export const MAX_BYTES = 2 * 1024 * 1024;
export const MAX_LINHAS = 5000;
export const ORIGENS = ["ifood", "99food", "mercado_pago", "pagbank", "banco"] as const;
export type OrigemExtrato = (typeof ORIGENS)[number];
export const TIPOS = ["previsto", "repasse", "taxa", "estorno", "ajuste"] as const;
export type TipoLancamento = (typeof TIPOS)[number];

export const ROTULO_ORIGEM: Record<OrigemExtrato, string> = { ifood: "iFood", "99food": "99Food", mercado_pago: "Mercado Pago", pagbank: "PagBank", banco: "Banco (crédito na conta)" };

export interface LinhaExtrato {
  linha: number;
  data: string;
  tipo: TipoLancamento;
  /** centavos com sinal: crédito > 0, débito < 0 */
  valorCentavos: number;
  descricao: string | null;
  idExterno: string | null;
  repasse: string | null;
  pedido: string | null;
  previstoPara: string | null;
  /** linha como veio no arquivo, pra auditoria */
  bruto: Record<string, string>;
}

export interface ErroLinha {
  linha: number;
  motivo: string;
}

export interface ResultadoCsv {
  linhas: LinhaExtrato[];
  erros: ErroLinha[];
  periodoIni: string | null;
  periodoFim: string | null;
}

export const COLUNAS_OBRIGATORIAS = ["data", "tipo", "valor"];
export const COLUNAS_OPCIONAIS = ["sentido", "descricao", "id_externo", "repasse", "pedido", "previsto_para"];

export const MODELO_CSV = [
  "data;tipo;valor;sentido;descricao;id_externo;repasse;pedido;previsto_para",
  "05/12/2026;previsto;540,00;credito;Repasse semanal;;R-1001;;10/12/2026",
  "10/12/2026;repasse;510,00;credito;Repasse R-1001;EXT-9001;R-1001;;",
  "11/12/2026;estorno;12,50;debito;Estorno pedido cancelado;EXT-9002;;A1B2C3D4;",
].join("\r\n");

function semAcento(s: string) {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
}

/** Divide um texto CSV com ";" respeitando aspas. */
function dividir(texto: string): string[][] {
  const linhas: string[][] = [];
  let campo = "";
  let linha: string[] = [];
  let aspas = false;
  for (let i = 0; i < texto.length; i++) {
    const c = texto[i];
    if (aspas) {
      if (c === '"' && texto[i + 1] === '"') {
        campo += '"';
        i++;
      } else if (c === '"') aspas = false;
      else campo += c;
    } else if (c === '"') aspas = true;
    else if (c === ";") {
      linha.push(campo);
      campo = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && texto[i + 1] === "\n") i++;
      linha.push(campo);
      campo = "";
      linhas.push(linha);
      linha = [];
    } else campo += c;
  }
  if (campo !== "" || linha.length > 0) {
    linha.push(campo);
    linhas.push(linha);
  }
  return linhas.filter((l) => l.some((c) => c.trim() !== ""));
}

export function lerData(texto: string): string | null {
  const t = texto.trim();
  let a: string, m: string, d: string;
  let r = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(t);
  if (r) [, d, m, a] = r;
  else if ((r = /^(\d{4})-(\d{2})-(\d{2})$/.exec(t))) [, a, m, d] = r;
  else return null;
  const dt = new Date(Date.UTC(+a, +m - 1, +d));
  if (dt.getUTCFullYear() !== +a || dt.getUTCMonth() !== +m - 1 || dt.getUTCDate() !== +d) return null;
  if (+a < 2000 || +a > 2100) return null;
  return `${a}-${m}-${d}`;
}

/** "R$ 1.234,56", "-10,5", "1234.56" -> centavos com sinal; null se inválido. Rejeita mais de 2 casas. */
export function lerValorCentavos(texto: string): number | null {
  let t = texto.trim().replace(/R\$\s*/i, "").replace(/\s/g, "");
  if (!t) return null;
  let sinal = 1;
  if (t.startsWith("-")) {
    sinal = -1;
    t = t.slice(1);
  } else if (t.startsWith("+")) t = t.slice(1);
  if (t.includes(",")) t = t.replace(/\./g, "").replace(",", ".");
  else if ((t.match(/\./g) ?? []).length > 1) return null;
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return null;
  const [inteiro, frac = ""] = t.split(".");
  const c = Number(inteiro) * 100 + Number((frac + "00").slice(0, 2));
  return Number.isSafeInteger(c) && c < 1e11 ? sinal * c : null;
}

export function lerCsvExtrato(texto: string): ResultadoCsv & { erroGeral?: string } {
  const vazio = { linhas: [], erros: [], periodoIni: null, periodoFim: null };
  if (texto.length > MAX_BYTES) return { ...vazio, erroGeral: "Arquivo maior que 2 MB." };
  const limpo = texto.replace(/^﻿/, "");
  const tabela = dividir(limpo);
  if (tabela.length === 0) return { ...vazio, erroGeral: "O arquivo está vazio." };
  const cab = tabela[0].map(semAcento);
  const falta = COLUNAS_OBRIGATORIAS.filter((c) => !cab.includes(c));
  if (falta.length > 0) return { ...vazio, erroGeral: `Faltam colunas obrigatórias: ${falta.join(", ")}. Use o modelo para baixar.` };
  const conhecidas = new Set([...COLUNAS_OBRIGATORIAS, ...COLUNAS_OPCIONAIS]);
  const desconhecida = cab.find((c) => !conhecidas.has(c));
  if (desconhecida) return { ...vazio, erroGeral: `Coluna desconhecida: "${desconhecida}". Colunas aceitas: ${[...conhecidas].join(", ")}.` };
  if (new Set(cab).size !== cab.length) return { ...vazio, erroGeral: "Há colunas repetidas no cabeçalho." };
  if (tabela.length - 1 > MAX_LINHAS) return { ...vazio, erroGeral: `Mais de ${MAX_LINHAS} linhas. Divida o arquivo por período.` };
  if (tabela.length === 1) return { ...vazio, erroGeral: "O arquivo só tem o cabeçalho." };

  const linhas: LinhaExtrato[] = [];
  const erros: ErroLinha[] = [];
  tabela.slice(1).forEach((celulas, i) => {
    const n = i + 2; // número da linha no arquivo (cabeçalho = 1)
    const bruto: Record<string, string> = {};
    cab.forEach((c, k) => (bruto[c] = (celulas[k] ?? "").trim()));
    if (celulas.length > cab.length && celulas.slice(cab.length).some((c) => c.trim())) return erros.push({ linha: n, motivo: "Mais campos do que colunas no cabeçalho." });
    const data = lerData(bruto.data);
    if (!data) return erros.push({ linha: n, motivo: `Data inválida: "${bruto.data}". Use dd/mm/aaaa ou aaaa-mm-dd.` });
    const tipo = semAcento(bruto.tipo) as TipoLancamento;
    if (!TIPOS.includes(tipo)) return erros.push({ linha: n, motivo: `Tipo inválido: "${bruto.tipo}". Use ${TIPOS.join(", ")}.` });
    const v = lerValorCentavos(bruto.valor);
    if (v === null) return erros.push({ linha: n, motivo: `Valor inválido: "${bruto.valor}". Use reais com até 2 casas.` });
    if (v === 0) return erros.push({ linha: n, motivo: "Valor zero não é um lançamento." });
    const sentido = semAcento(bruto.sentido ?? "");
    if (sentido && sentido !== "credito" && sentido !== "debito") return erros.push({ linha: n, motivo: `Sentido inválido: "${bruto.sentido}". Use credito ou debito.` });
    const assinado = bruto.valor.trim().startsWith("-") ? -1 : bruto.valor.trim().startsWith("+") ? 1 : 0;
    let sinal: 1 | -1;
    if (sentido) {
      sinal = sentido === "credito" ? 1 : -1;
      if (assinado !== 0 && assinado !== sinal) return erros.push({ linha: n, motivo: "O sinal do valor contradiz a coluna sentido." });
    } else if (assinado !== 0) sinal = assinado as 1 | -1;
    else if (tipo === "ajuste") return erros.push({ linha: n, motivo: "Ajuste precisa de sentido (credito/debito) ou valor com sinal." });
    else sinal = tipo === "taxa" || tipo === "estorno" ? -1 : 1;
    if (tipo === "previsto" && sinal === -1) return erros.push({ linha: n, motivo: "Valor previsto não pode ser débito." });
    const previstoPara = bruto.previsto_para ? lerData(bruto.previsto_para) : null;
    if (bruto.previsto_para && !previstoPara) return erros.push({ linha: n, motivo: `Data prevista inválida: "${bruto.previsto_para}".` });
    const limitar = (s: string | undefined, max: number) => (s && s.length > 0 ? s.slice(0, max) : null);
    linhas.push({
      linha: n,
      data,
      tipo,
      valorCentavos: sinal * Math.abs(v),
      descricao: limitar(bruto.descricao, 200),
      idExterno: limitar(bruto.id_externo, 120),
      repasse: limitar(bruto.repasse, 120),
      pedido: limitar(bruto.pedido, 120),
      previstoPara,
      bruto,
    });
  });
  const datas = linhas.map((l) => l.data).sort();
  return { linhas, erros, periodoIni: datas[0] ?? null, periodoFim: datas.at(-1) ?? null };
}
