// Dados fiscais do produto e padrão da loja. O sistema não decide regra tributária: só valida o FORMATO do que
// a loja informou e usa "valor do produto, senão o padrão da loja".

export type DadosFiscaisProduto = {
  ncm: string | null;
  cfop: string | null;
  origem: string | null;
  situacaoTributaria: string | null;
  unidade: string | null;
  // Exigidos só na NF-e (doc do Focus); a NFC-e não os usa.
  pisSituacao?: string | null;
  cofinsSituacao?: string | null;
  // CEST (7 dígitos): só por produto, sem padrão do depósito. O Focus o exige para ICMS-ST.
  cest?: string | null;
};

export type PadraoFiscal = {
  cfop: string | null;
  origem: string | null;
  situacaoTributaria: string | null;
  unidade: string | null;
  pisSituacao?: string | null;
  cofinsSituacao?: string | null;
};

export type ItemFiscalResolvido = {
  ncm: string;
  cfop: string;
  origem: string;
  situacaoTributaria: string;
  unidade: string;
  pisSituacao: string | null;
  cofinsSituacao: string | null;
  cest: string | null;
};

const somenteDigitos = (v: string) => v.replace(/\D/g, "");

// Campo vazio = null (usa o padrão). Devolve string de erro se o formato é inválido.
export function validarCampoFiscal(
  campo: "ncm" | "cfop" | "origem" | "situacaoTributaria" | "unidade" | "pis" | "cofins" | "cest",
  bruto: string,
): { valor: string | null; erro?: string } {
  const t = bruto.trim();
  if (t === "") return { valor: null };
  switch (campo) {
    case "ncm": {
      const d = somenteDigitos(t);
      return d.length === 8 ? { valor: d } : { valor: null, erro: "NCM deve ter 8 dígitos." };
    }
    case "cfop": {
      const d = somenteDigitos(t);
      return d.length === 4 ? { valor: d } : { valor: null, erro: "CFOP deve ter 4 dígitos." };
    }
    case "cest": {
      // Aceita a máscara 10.001.00; o formato do Focus é um número de 7 dígitos.
      const d = somenteDigitos(t);
      return d.length === 7 ? { valor: d } : { valor: null, erro: "CEST deve ter 7 dígitos (ex.: 10.001.00)." };
    }
    case "origem":
      return /^[0-8]$/.test(t) ? { valor: t } : { valor: null, erro: "Origem deve ser um dígito de 0 a 8." };
    case "situacaoTributaria":
      return /^\d{2,3}$/.test(t)
        ? { valor: t }
        : { valor: null, erro: "Situação tributária deve ter 2 ou 3 dígitos (CST ou CSOSN)." };
    case "pis":
    case "cofins":
      return /^\d{2}$/.test(t)
        ? { valor: t }
        : { valor: null, erro: `Situação tributária de ${campo === "pis" ? "PIS" : "COFINS"} deve ter 2 dígitos.` };
    case "unidade":
      // Limite de 6 caracteres do campo de unidade no layout da NF-e.
      return t.length <= 6
        ? { valor: t.toUpperCase() }
        : { valor: null, erro: "Unidade fiscal aceita até 6 caracteres (ex.: UN, CX, SC)." };
  }
}

// Falta = lista de rótulos do que ainda precisa ser preenchido (para avisar antes de emitir).
export function resolverItemFiscal(
  produto: DadosFiscaisProduto,
  padrao: PadraoFiscal,
  opcoes: { exigirPisCofins?: boolean } = {},
): { item: ItemFiscalResolvido | null; faltando: string[] } {
  const ncm = produto.ncm;
  const cfop = produto.cfop ?? padrao.cfop;
  const origem = produto.origem ?? padrao.origem;
  const situacaoTributaria = produto.situacaoTributaria ?? padrao.situacaoTributaria;
  const unidade = produto.unidade ?? padrao.unidade;

  const pisSituacao = produto.pisSituacao ?? padrao.pisSituacao ?? null;
  const cofinsSituacao = produto.cofinsSituacao ?? padrao.cofinsSituacao ?? null;

  const faltando: string[] = [];
  if (!ncm) faltando.push("NCM");
  if (!cfop) faltando.push("CFOP");
  if (!origem) faltando.push("origem da mercadoria");
  if (!situacaoTributaria) faltando.push("situação tributária");
  if (!unidade) faltando.push("unidade fiscal");
  if (opcoes.exigirPisCofins) {
    if (!pisSituacao) faltando.push("situação do PIS");
    if (!cofinsSituacao) faltando.push("situação do COFINS");
  }

  if (faltando.length > 0 || !ncm || !cfop || !origem || !situacaoTributaria || !unidade) {
    return { item: null, faltando };
  }
  return {
    item: { ncm, cfop, origem, situacaoTributaria, unidade, pisSituacao, cofinsSituacao, cest: produto.cest ?? null },
    faltando: [],
  };
}
