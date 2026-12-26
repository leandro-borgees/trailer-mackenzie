// Cliente da API do Focus NFe (v2) para NF-e, NFC-e e NFS-e. ÚNICO arquivo que
// conhece o Focus: o resto do sistema chama emitir/consultar/cancelar e recebe
// um resultado neutro (trocar de fornecedor = reescrever só este arquivo).
//
// Baseado em doc.focusnfe.com.br (lida em 23/09/2026):
// - Base: https://homologacao.focusnfe.com.br/v2 e https://api.focusnfe.com.br/v2
// - Auth: HTTP Basic, token da EMPRESA como usuário, senha vazia.
// - POST /nfe|/nfce|/nfse?ref=..., GET /{tipo}/{ref}, DELETE /{tipo}/{ref} com
//   {justificativa} (15-255 caracteres).
// - NFC-e é síncrona (autoriza ou rejeita na mesma requisição); NF-e e NFS-e
//   podem responder "processando_autorizacao" e terminar por webhook/consulta.
// NÃO CONFIRMADO na doc (tratado com tolerância, revisar no sandbox): nomes dos
// campos de chave/XML/DANFE da NFC-e e o formato exato de `erros` da NF-e/NFC-e.

export type Ambiente = "homologacao" | "producao";
export type TipoNota = "nfe" | "nfce" | "nfse";
export type StatusNota = "processando" | "autorizada" | "rejeitada" | "cancelada";

export type ResultadoNota = {
  status: StatusNota;
  numero: string | null;
  serie: string | null;
  chave: string | null;
  caminhoXml: string | null;
  caminhoDanfe: string | null;
  erros: string[];
  bruto: unknown; // resposta original, para gravar em notas_fiscais_eventos
};

export type ResultadoCancelamento = {
  cancelado: boolean;
  mensagem: string | null;
  bruto: unknown;
};

export class ErroFocus extends Error {
  status: number;
  corpo: unknown;

  constructor(mensagem: string, status: number, corpo: unknown = null) {
    super(mensagem);
    this.status = status;
    this.corpo = corpo;
  }
}

const URL_BASE: Record<Ambiente, string> = {
  homologacao: "https://homologacao.focusnfe.com.br/v2",
  producao: "https://api.focusnfe.com.br/v2",
};

const CAMINHO: Record<TipoNota, string> = { nfe: "/nfe", nfce: "/nfce", nfse: "/nfse" };

type Registro = Record<string, unknown>;

function texto(valor: unknown): string | null {
  if (typeof valor === "string" && valor.trim() !== "") return valor;
  if (typeof valor === "number") return String(valor);
  return null;
}

function extrairErros(corpo: Registro): string[] {
  const lista: string[] = [];
  const erros = corpo.erros;
  if (Array.isArray(erros)) {
    for (const e of erros) {
      if (typeof e === "string") lista.push(e);
      else if (e && typeof e === "object") {
        const { mensagem, correcao, campo } = e as Registro;
        const m = texto(mensagem);
        if (!m) continue;
        const comCampo = texto(campo) ? `${texto(campo)}: ${m}` : m;
        lista.push(texto(correcao) ? `${comCampo} (${texto(correcao)})` : comCampo);
      }
    }
  }
  const sefaz = texto(corpo.mensagem_sefaz);
  if (lista.length === 0 && sefaz) lista.push(sefaz);
  return lista;
}

function mensagemDeErroHttp(corpo: unknown, status: number): string {
  if (corpo && typeof corpo === "object") {
    const c = corpo as Registro;
    const erros = extrairErros(c);
    if (erros.length > 0) return erros.join(" ");
    const m = texto(c.mensagem);
    if (m) return m;
  }
  return `Focus NFe falhou (${status}).`;
}

// Traduz o `status` do Focus. Desconhecido vira erro: melhor falhar alto do que
// gravar "processando" para sempre numa resposta que não entendemos.
function traduzirStatus(bruto: string | null, httpStatus: number, corpo: unknown): StatusNota {
  switch (bruto) {
    case "autorizado":
      return "autorizada";
    case "processando_autorizacao":
      return "processando";
    case "erro_autorizacao":
    case "denegado": // NFC-e/NF-e denegada pela SEFAZ: não autorizou, tratada como rejeitada
      return "rejeitada";
    case "cancelado":
      return "cancelada";
    default:
      throw new ErroFocus(`Status desconhecido do Focus NFe: ${bruto ?? "ausente"}.`, httpStatus, corpo);
  }
}

export function normalizarResposta(corpo: unknown, httpStatus: number): ResultadoNota {
  const c = (corpo && typeof corpo === "object" ? corpo : {}) as Registro;
  const statusBruto = texto(c.status);
  const status = traduzirStatus(statusBruto, httpStatus, corpo);
  let erros = status === "rejeitada" ? extrairErros(c) : [];
  if (status === "rejeitada" && erros.length === 0) {
    erros = [texto(c.mensagem) ?? (statusBruto === "denegado" ? "Nota denegada pela SEFAZ." : "Nota rejeitada.")];
  }
  return {
    status,
    numero: texto(c.numero),
    serie: texto(c.serie) ?? texto(c.serie_rps),
    chave: texto(c.chave_nfe),
    caminhoXml: texto(c.caminho_xml_nota_fiscal),
    // NFS-e usa url_danfse; NF-e usa caminho_danfe.
    caminhoDanfe: texto(c.caminho_danfe) ?? texto(c.url_danfse),
    erros,
    bruto: corpo,
  };
}

export type OpcoesFocus = {
  token: string; // token da EMPRESA (homologação ou produção, conforme o ambiente)
  ambiente: Ambiente;
  fetchImpl?: typeof fetch; // injetável nos testes
  timeoutMs?: number;
};

export function criarClienteFocus({ token, ambiente, fetchImpl = fetch, timeoutMs = 60_000 }: OpcoesFocus) {
  const autorizacao = `Basic ${Buffer.from(`${token}:`).toString("base64")}`;

  async function chamar(metodo: "GET" | "POST" | "DELETE", caminho: string, body?: unknown) {
    const resposta = await fetchImpl(`${URL_BASE[ambiente]}${caminho}`, {
      method: metodo,
      headers: { Authorization: autorizacao, Accept: "application/json", "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: "no-store",
      signal: AbortSignal.timeout(timeoutMs),
    });
    const corpo: unknown = await resposta.json().catch(() => null);
    return { resposta, corpo };
  }

  function referenciaValida(ref: string) {
    // Vai no path e na query: só caracteres seguros.
    if (!/^[A-Za-z0-9_-]{1,100}$/.test(ref)) throw new Error("Referência fiscal inválida.");
    return ref;
  }

  return {
    async emitir(tipo: TipoNota, ref: string, payload: unknown): Promise<ResultadoNota> {
      const { resposta, corpo } = await chamar(
        "POST",
        `${CAMINHO[tipo]}?ref=${encodeURIComponent(referenciaValida(ref))}`,
        payload,
      );
      if (!resposta.ok) throw new ErroFocus(mensagemDeErroHttp(corpo, resposta.status), resposta.status, corpo);
      return normalizarResposta(corpo, resposta.status);
    },

    /** Resposta crua com os dados da nota e o protocolo: é com ela que se monta o cupom. */
    async consultarCompleta(tipo: TipoNota, ref: string): Promise<unknown> {
      const { resposta, corpo } = await chamar("GET", `${CAMINHO[tipo]}/${referenciaValida(ref)}?completa=1`);
      if (!resposta.ok) throw new ErroFocus(mensagemDeErroHttp(corpo, resposta.status), resposta.status, corpo);
      return corpo;
    },

    async consultar(tipo: TipoNota, ref: string): Promise<ResultadoNota> {
      const { resposta, corpo } = await chamar("GET", `${CAMINHO[tipo]}/${referenciaValida(ref)}`);
      if (!resposta.ok) throw new ErroFocus(mensagemDeErroHttp(corpo, resposta.status), resposta.status, corpo);
      return normalizarResposta(corpo, resposta.status);
    },

    async cancelar(tipo: TipoNota, ref: string, justificativa: string): Promise<ResultadoCancelamento> {
      const j = justificativa.trim();
      if (j.length < 15 || j.length > 255) {
        throw new Error("A justificativa do cancelamento deve ter de 15 a 255 caracteres.");
      }
      const { resposta, corpo } = await chamar("DELETE", `${CAMINHO[tipo]}/${referenciaValida(ref)}`, {
        justificativa: j,
      });
      if (!resposta.ok) throw new ErroFocus(mensagemDeErroHttp(corpo, resposta.status), resposta.status, corpo);
      const c = (corpo && typeof corpo === "object" ? corpo : {}) as Registro;
      const status = texto(c.status);
      return {
        cancelado: status === "cancelado",
        mensagem: texto(c.mensagem_sefaz) ?? extrairErros(c)[0] ?? null,
        bruto: corpo,
      };
    },
  };
}
