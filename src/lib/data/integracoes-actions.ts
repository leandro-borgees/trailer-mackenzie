"use client";

async function chamar<T>(caminho: string, corpo: Record<string, unknown>): Promise<T> {
  const resposta = await fetch(`/api/integracoes/ifood/${caminho}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(corpo),
  });
  const dados = await resposta.json().catch(() => ({}));
  if (!resposta.ok) throw Object.assign(new Error(dados.error ?? "Algo deu errado. Tente de novo."), { dados });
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
  conflito?: boolean;
}

export interface PreviaCardapio {
  fonte: { id: string; nome: string };
  fonteImplicita: boolean;
  contas: { id: string; nome: string; fonte: boolean }[];
  campos: string[];
  itens: ItemPreviaCardapio[];
  conflitos: string[];
  removidos: string[];
  avisos: string[];
}

export interface PreviaTrocaFonte {
  atual: { id: string; nome: string } | null;
  nova: { id: string; nome: string };
  vinculados: { item: string; produto: string }[];
  semVinculo: { itemId: string; item: string; sugestao: { id: string; nome: string } | null }[];
  paraRevisao: string[];
}

export function previaTrocaFonte(lojaId: string, novaId: string) {
  return chamar<PreviaTrocaFonte>("cardapio/fonte", { lojaId, acao: "previa", novaId });
}

export function trocarFonteCatalogo(lojaId: string, novaId: string, esperadaId: string | null) {
  return chamar<{ alterada: boolean }>("cardapio/fonte", { lojaId, acao: "trocar", novaId, esperadaId });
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
export interface ResultadoContaPausa {
  conexaoId: string;
  conta: string;
  estado: "confirmado" | "falhou" | "manual";
  detalhe?: string;
}

export async function sincronizarDisponibilidadeIfood(produtoId: string, disponivel: boolean): Promise<ResultadoContaPausa[]> {
  const dados = await chamar<{ contas?: ResultadoContaPausa[] }>("cardapio/status", { produtoId, disponivel });
  return dados.contas ?? [];
}

/** Depois de salvar o preço de um produto: leva o preço base ao iFood em cada conta vinculada (resultado por conta). */
export async function sincronizarPrecoIfood(produtoId: string): Promise<ResultadoContaPausa[]> {
  const dados = await chamar<{ contas?: ResultadoContaPausa[] }>("cardapio/preco", { produtoId });
  return dados.contas ?? [];
}

/** Depois de salvar complementos: leva preço/status das opções alteradas ao iFood. Devolve o que falhou. */
export async function sincronizarComplementosIfood(produtoId: string, precos: string[], status: string[]): Promise<string[]> {
  const dados = await chamar<{ falhas?: string[] }>("cardapio/complementos", { produtoId, precos, status });
  return dados.falhas ?? [];
}

export type CanalIfood = { contexto: "DEFAULT" | "WHITELABEL" | "INDOOR"; preco?: number; disponivel?: boolean };

/** "Enviar ao iFood": cria ou atualiza o produto no catálogo (com preço/status por canal, se informados). */
export type HorarioIfood = { dias: string[]; inicio: string; fim: string };

export function enviarProdutoAoIfood(lojaId: string, produtoId: string, canais: CanalIfood[] = [], horarios: HorarioIfood[] = []) {
  return chamar<{ ok: true; itemId: string; criado: boolean }>("cardapio/publicar", { lojaId, produtoId, canais, horarios });
}

/** Preço e/ou status por canal de um produto que já está no iFood. */
export function definirCanaisIfood(lojaId: string, produtoId: string, canais: CanalIfood[]) {
  return chamar<{ ok: true }>("cardapio/canais", { lojaId, produtoId, canais });
}

export interface ResultadoLoteIfood {
  lotes: { rota: "price" | "status"; batchId: string; ok: number; falhas: number }[];
  ignorados: string[];
}

/** Preço/disponibilidade de vários produtos de uma vez. */
export function atualizarLoteIfood(lojaId: string, mudancas: { produtoId: string; preco?: number; disponivel?: boolean }[]) {
  return chamar<ResultadoLoteIfood>("cardapio/lote", { lojaId, mudancas });
}

export interface CardapioDoIfood {
  conta: string;
  catalogos: { id: string; contextos: string[]; status: string | null }[];
  categorias: { id: string; nome: string; status: string | null; itens: { id: string; nome: string; preco: number; status: string | null; horarios: string[] }[] }[];
}

/** O que está no iFood agora (somente leitura). */
export function lerCardapioDoIfoodNaTela(lojaId: string) {
  return chamar<CardapioDoIfood>("cardapio/catalogo", { lojaId });
}

// ---- Entregador do iFood (Shipping) para pedido do site ----
export interface CotacaoEntregaIfood {
  quoteId: string;
  valorFrete: number;
  distanciaKm: number;
  prazoMinMin: number;
  prazoMaxMin: number;
  expiraEm: string | null;
}

const shipping = <T,>(pedidoId: string, acao: string, extra: Record<string, unknown> = {}) => chamar<T>("shipping", { pedidoId, acao, ...extra });

export const cotarEntregadorIfood = (pedidoId: string) => shipping<{ cotacao: CotacaoEntregaIfood; conexaoId: string }>(pedidoId, "cotar");
/** O servidor cota de novo: se o valor mudou, recusa com 409 e devolve a cotação nova em `error.dados.cotacao`. */
export const chamarEntregadorIfood = (pedidoId: string, valorFrete: number, conexaoId: string) => shipping<{ ok: true }>(pedidoId, "registrar", { valorFrete, conexaoId });
export const motivosCancelarEntregaIfood = (pedidoId: string) => shipping<{ motivos: { codigo: string; descricao: string }[] }>(pedidoId, "motivos");
export const cancelarEntregaDoIfood = (pedidoId: string, codigo: string) => shipping<{ ok: true }>(pedidoId, "cancelar", { codigo });
export const responderEnderecoEntregaIfood = (pedidoId: string, op: "aceitar" | "negar" | "confirmar") => shipping<{ ok: true }>(pedidoId, "endereco", { op });
export const atualizarEntregaIfood = (pedidoId: string) => shipping<{ ok: true; localizacao: { lat: number; lng: number; previstoEm: string | null } | null; confianca: string | null }>(pedidoId, "atualizar");

// Pedido que nasceu no iFood (entrega da loja) pedindo entregador do iFood (Shipping "na plataforma").
export const cotarEntregadorPlataformaIfood = (pedidoId: string) => shipping<{ cotacao: CotacaoEntregaIfood; conexaoId: string }>(pedidoId, "cotarPlataforma");
/** O servidor cota de novo: se o valor mudou, recusa com 409 e devolve a cotação nova em `error.dados.cotacao`. */
export const pedirEntregadorPlataformaIfood = (pedidoId: string, valorFrete: number) => shipping<{ ok: true }>(pedidoId, "solicitarPlataforma", { valorFrete });
export const cancelarPedidoDeEntregadorPlataformaIfood = (pedidoId: string) => shipping<{ ok: true }>(pedidoId, "cancelarPlataforma");
