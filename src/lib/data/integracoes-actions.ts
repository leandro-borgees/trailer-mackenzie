"use client";

async function chamar<T>(caminho: string, corpo: Record<string, unknown>): Promise<T> {
  const resposta = await fetch(`/api/integracoes/ifood/${caminho}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(corpo),
  });
  const dados = await resposta.json().catch(() => ({}));
  if (!resposta.ok) throw new Error(dados.error ?? "Algo deu errado. Tente de novo.");
  return dados as T;
}

export function iniciarConexaoIfood(lojaId: string) {
  return chamar<{ userCode: string; verificationUrl: string; expiraEm: string }>("iniciar", { lojaId });
}

export function autorizarConexaoIfood(lojaId: string, authorizationCode: string) {
  return chamar<{ conectada?: boolean; escolher?: { id: string; nome: string }[]; informarMerchant?: boolean }>("autorizar", {
    lojaId,
    authorizationCode,
  });
}

export function vincularLojaIfood(lojaId: string, merchantId: string, manual = false) {
  return chamar<{ conectada: boolean }>("vincular", { lojaId, merchantId, manual });
}

export function desconectarIfood(lojaId: string) {
  return chamar<{ ok: boolean }>("desconectar", { lojaId });
}

export interface ItemPreviaCardapio {
  nome: string;
  categoria: string;
  preco: number;
  grupos: number;
  situacao: "novo" | "atualizado" | "igual";
}

export interface PreviaCardapio {
  itens: ItemPreviaCardapio[];
  removidos: string[];
  avisos: string[];
}

export interface ResultadoImportacaoCardapio {
  criados: number;
  atualizados: number;
  iguais: number;
  erros: string[];
}

export function previaCardapioIfood(lojaId: string) {
  return chamar<PreviaCardapio>("cardapio/previa", { lojaId });
}

export function importarCardapioIfood(lojaId: string) {
  return chamar<ResultadoImportacaoCardapio>("cardapio/importar", { lojaId });
}

export function configurarIfood(lojaId: string, config: { sincronizarAberto: boolean }) {
  return chamar<{ ok: boolean }>("config", { lojaId, ...config });
}

/** Pausa/reativa no iFood o item importado; devolve se houve sincronização. */
export async function sincronizarDisponibilidadeIfood(produtoId: string, disponivel: boolean): Promise<boolean> {
  const dados = await chamar<{ sincronizado?: boolean }>("cardapio/status", { produtoId, disponivel });
  return !!dados.sincronizado;
}
