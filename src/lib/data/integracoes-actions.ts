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

export function iniciarConexaoIfood(lojaId: string, conexaoId?: string) {
  return chamar<{ sessaoId: string; userCode: string; verificationUrl: string; expiraEm: string }>("iniciar", { lojaId, conexaoId });
}

export interface LojaIfoodParaEscolher {
  id: string;
  nome: string;
  /** já está ligada a uma conta desta loja */
  jaConectada: boolean;
  nomeConta: string | null;
}

export function autorizarConexaoIfood(lojaId: string, sessaoId: string, authorizationCode: string) {
  return chamar<{ conectada?: boolean; contas?: number; sessaoId?: string; escolher?: LojaIfoodParaEscolher[]; informarMerchant?: boolean }>("autorizar", {
    lojaId,
    sessaoId,
    authorizationCode,
  });
}

export function vincularLojasIfood(lojaId: string, sessaoId: string, merchantIds: string[], manual = false) {
  return chamar<{ conectada: boolean; contas: number; duplicadas: number }>("vincular", { lojaId, sessaoId, merchantIds, manual });
}

export function desconectarIfood(lojaId: string, conexaoId: string) {
  return chamar<{ ok: boolean }>("desconectar", { lojaId, conexaoId });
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

export function configurarIfood(lojaId: string, conexaoId: string, config: { sincronizarAberto?: boolean; nomeCurto?: string }) {
  return chamar<{ ok: boolean }>("config", { lojaId, conexaoId, ...config });
}

/** Pausa/reativa no iFood o item importado; devolve se houve sincronização. */
export async function sincronizarDisponibilidadeIfood(produtoId: string, disponivel: boolean): Promise<boolean> {
  const dados = await chamar<{ sincronizado?: boolean }>("cardapio/status", { produtoId, disponivel });
  return !!dados.sincronizado;
}
