// API de empresas do Focus NFe: cada loja vira uma empresa na conta da plataforma. Usa o token PRINCIPAL
// (FOCUS_NFE_TOKEN_PRINCIPAL), diferente do token por empresa de focus.ts. Regimes: 1 Simples, 2 excesso, 3 normal, 4 MEI.

import { soDigitos as somenteDigitos } from "../documento";

export type RegimeTributario = "mei" | "simples_nacional" | "simples_nacional_excesso" | "regime_normal";

export const CODIGO_REGIME: Record<RegimeTributario, number> = {
  mei: 4,
  simples_nacional: 1,
  simples_nacional_excesso: 2,
  regime_normal: 3,
};

export type DadosEmpresa = {
  razaoSocial: string;
  nomeFantasia?: string | null;
  cnpj: string;
  inscricaoEstadual?: string | null;
  inscricaoMunicipal?: string | null;
  regime: RegimeTributario;
  email?: string | null;
  telefone?: string | null;
  logradouro: string;
  numero: string;
  complemento?: string | null;
  bairro: string;
  municipio: string;
  uf: string;
  cep: string;
  habilitaNfe: boolean;
  habilitaNfce: boolean;
  habilitaNfse: boolean;
  certificado?: { arquivoBase64: string; senha: string } | null;
  // CSC e ID do token da NFC-e (gerados na SEFAZ); campos csc_nfce_* e id_token_nfce_* da doc do Focus.
  nfce?: {
    cscProducao?: string | null;
    idTokenProducao?: string | null;
    cscHomologacao?: string | null;
    idTokenHomologacao?: string | null;
  } | null;
};

export type EmpresaFocus = {
  id: string | null;
  tokenHomologacao: string | null;
  tokenProducao: string | null;
  certificadoValidoAte: string | null; // AAAA-MM-DD
  certificadoCnpj: string | null;
  bruto: unknown;
};

export class ErroFocusEmpresas extends Error {
  status: number;
  constructor(mensagem: string, status: number) {
    super(mensagem);
    this.status = status;
  }
}

const URL_BASE = "https://api.focusnfe.com.br/v2";

type Registro = Record<string, unknown>;

function texto(valor: unknown): string | null {
  if (typeof valor === "string" && valor.trim() !== "") return valor;
  if (typeof valor === "number") return String(valor);
  return null;
}

export function montarCorpoEmpresa(d: DadosEmpresa): Registro {
  const corpo: Registro = {
    nome: d.razaoSocial,
    nome_fantasia: d.nomeFantasia || undefined,
    cnpj: somenteDigitos(d.cnpj),
    inscricao_estadual: d.inscricaoEstadual ? somenteDigitos(d.inscricaoEstadual) : undefined,
    inscricao_municipal: d.inscricaoMunicipal ? somenteDigitos(d.inscricaoMunicipal) : undefined,
    regime_tributario: CODIGO_REGIME[d.regime],
    email: d.email || undefined,
    telefone: d.telefone ? somenteDigitos(d.telefone) : undefined,
    logradouro: d.logradouro,
    numero: d.numero,
    complemento: d.complemento || undefined,
    bairro: d.bairro,
    municipio: d.municipio,
    uf: d.uf.toUpperCase(),
    cep: somenteDigitos(d.cep),
    habilita_nfe: d.habilitaNfe,
    habilita_nfce: d.habilitaNfce,
    habilita_nfse: d.habilitaNfse,
  };
  if (d.nfce) {
    // Só envia o que existe: campo ausente não apaga o que o Focus já tem.
    if (d.nfce.cscProducao) corpo.csc_nfce_producao = d.nfce.cscProducao;
    if (d.nfce.idTokenProducao) corpo.id_token_nfce_producao = d.nfce.idTokenProducao;
    if (d.nfce.cscHomologacao) corpo.csc_nfce_homologacao = d.nfce.cscHomologacao;
    if (d.nfce.idTokenHomologacao) corpo.id_token_nfce_homologacao = d.nfce.idTokenHomologacao;
  }
  if (d.certificado) {
    corpo.arquivo_certificado_base64 = d.certificado.arquivoBase64;
    corpo.senha_certificado = d.certificado.senha;
  }
  return corpo;
}

// Só a data (AAAA-MM-DD) da validade, para a coluna `date`.
function apenasData(valor: unknown): string | null {
  const t = texto(valor);
  const m = t?.match(/^(\d{4}-\d{2}-\d{2})/);
  return m ? m[1] : null;
}

export function normalizarEmpresa(corpo: unknown): EmpresaFocus {
  const c = (corpo && typeof corpo === "object" ? corpo : {}) as Registro;
  return {
    id: texto(c.id),
    tokenHomologacao: texto(c.token_homologacao),
    tokenProducao: texto(c.token_producao),
    certificadoValidoAte: apenasData(c.certificado_valido_ate),
    certificadoCnpj: texto(c.certificado_cnpj),
    bruto: corpo,
  };
}

// A doc do Focus (doc.focusnfe.com.br/reference/criar_empresa) mostra que "mensagem" no
// nivel raiz e sempre o texto generico "Erro de validacao" quando ha "erros"; o detalhe
// util (campo + motivo) fica dentro do array "erros". Por isso ele tem prioridade.
function mensagemDeErro(corpo: unknown, status: number): string {
  if (corpo && typeof corpo === "object") {
    const c = corpo as Registro;
    if (Array.isArray(c.erros)) {
      const partes = c.erros
        .map((e) => (typeof e === "string" ? e : texto((e as Registro)?.mensagem)))
        .filter(Boolean);
      // A Focus pode reportar o mesmo motivo pra mais de um campo (ex.: municipio E
      // codigo_municipio_ibge quando o par nao bate) - sem isso a mensagem repete.
      const unicas = [...new Set(partes)];
      if (unicas.length) return unicas.join(" ");
    }
    const m = texto(c.mensagem);
    if (m) return m;
  }
  return `Focus NFe falhou (${status}).`;
}

export function criarClienteEmpresasFocus({
  tokenPrincipal,
  fetchImpl = fetch,
  timeoutMs = 60_000,
}: {
  tokenPrincipal: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}) {
  const autorizacao = `Basic ${Buffer.from(`${tokenPrincipal}:`).toString("base64")}`;

  async function chamar(metodo: "GET" | "POST" | "PUT", caminho: string, body?: unknown): Promise<EmpresaFocus> {
    const resposta = await fetchImpl(`${URL_BASE}${caminho}`, {
      method: metodo,
      headers: { Authorization: autorizacao, Accept: "application/json", "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: "no-store",
      signal: AbortSignal.timeout(timeoutMs),
    });
    const corpo: unknown = await resposta.json().catch(() => null);
    if (!resposta.ok) throw new ErroFocusEmpresas(mensagemDeErro(corpo, resposta.status), resposta.status);
    return normalizarEmpresa(corpo);
  }

  function idValido(id: string) {
    if (!/^[A-Za-z0-9_-]{1,50}$/.test(id)) throw new Error("Identificador de empresa inválido.");
    return id;
  }

  return {
    criar: async (dados: DadosEmpresa, opcoes: { dryRun?: boolean } = {}) =>
      chamar("POST", `/empresas${opcoes.dryRun ? "?dry_run=1" : ""}`, montarCorpoEmpresa(dados)),
    atualizar: async (id: string, dados: DadosEmpresa, opcoes: { dryRun?: boolean } = {}) =>
      chamar("PUT", `/empresas/${idValido(id)}${opcoes.dryRun ? "?dry_run=1" : ""}`, montarCorpoEmpresa(dados)),
    consultar: async (id: string) => chamar("GET", `/empresas/${idValido(id)}`),
  };
}
