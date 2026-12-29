import type { ProdutoGrupo } from "@/lib/types";

// Aceita vírgula ou ponto como decimal (digitação à brasileira), mas sem o perdão de
// numeroDigitado (que vira 0 pra texto inválido): aqui um preço digitado errado precisa
// continuar acusando erro, não virar silenciosamente grátis.
function precoDigitado(texto: string): number {
  return Number(texto.trim().replace(",", "."));
}

// Rascunho de complementos no editor do admin: números ficam como texto pra
// digitação livre nos inputs; `id` presente = já existe no banco.

export interface OpcaoRascunho {
  id?: string;
  nome: string;
  preco: string;
  disponivel: boolean;
  ifood_opcao_id?: string | null;
  imagem_url?: string | null;
  /** foto escolhida e ainda não enviada */
  imagemArquivo?: File | null;
  /** quantas vezes esta opção pode se repetir no item; vazio = sem limite próprio (texto, pra digitação livre) */
  limite?: string;
}

export interface GrupoRascunho {
  id?: string;
  nome: string;
  minimo: string;
  maximo: string;
  ifood_grupo_id?: string | null;
  opcoes: OpcaoRascunho[];
}

export function paraRascunho(grupos: ProdutoGrupo[]): GrupoRascunho[] {
  return grupos.map((g) => ({
    id: g.id,
    nome: g.nome,
    minimo: String(g.minimo),
    maximo: String(g.maximo),
    ifood_grupo_id: g.ifood_grupo_id ?? null,
    opcoes: g.opcoes.map((o) => ({
      id: o.id,
      nome: o.nome,
      preco: String(o.preco),
      disponivel: o.disponivel,
      ifood_opcao_id: o.ifood_opcao_id ?? null,
      imagem_url: o.imagem_url ?? null,
      limite: o.limite_repeticao != null ? String(o.limite_repeticao) : "",
    })),
  }));
}

export function grupoVazio(): GrupoRascunho {
  return { nome: "", minimo: "0", maximo: "1", opcoes: [{ nome: "", preco: "0", disponivel: true }] };
}

/** Mensagem do primeiro problema, ou null se o rascunho pode ser salvo. As
 * regras espelham as do banco (maximo >= 1, maximo >= minimo, preço >= 0) e
 * as de criar_pedido (o cliente nunca deve escolher um grupo impossível). */
export function validarGrupos(grupos: GrupoRascunho[]): string | null {
  for (const g of grupos) {
    const nome = g.nome.trim();
    if (!nome) return "Todo grupo de complementos precisa de um nome.";
    const minimo = Number(g.minimo);
    const maximo = Number(g.maximo);
    if (!Number.isInteger(minimo) || minimo < 0) return `"${nome}": o mínimo deve ser 0 ou mais.`;
    if (!Number.isInteger(maximo) || maximo < 1) return `"${nome}": o máximo deve ser 1 ou mais.`;
    if (maximo < minimo) return `"${nome}": o máximo não pode ser menor que o mínimo.`;

    const opcoes = g.opcoes.filter((o) => o.nome.trim());
    if (opcoes.length === 0) return `"${nome}": adicione pelo menos uma opção.`;
    for (const o of opcoes) {
      const preco = precoDigitado(o.preco);
      if (o.preco.trim() === "" || !Number.isFinite(preco) || preco < 0) return `"${nome}" / "${o.nome.trim()}": preço inválido.`;
      if (o.limite?.trim()) {
        const limite = Number(o.limite);
        if (!Number.isInteger(limite) || limite < 1) return `"${nome}" / "${o.nome.trim()}": o limite de repetição deve ser 1 ou mais.`;
      }
    }
    // grupo obrigatório precisa de opções disponíveis pra ser possível de cumprir
    if (minimo > 0 && !opcoes.some((o) => o.disponivel)) return `"${nome}" é obrigatório, mas nenhuma opção está disponível.`;
  }
  return null;
}

/** Tira opções sem nome e grupos que ficaram sem nenhuma. */
export function limparRascunho(grupos: GrupoRascunho[]): GrupoRascunho[] {
  return grupos
    .map((g) => ({ ...g, nome: g.nome.trim(), opcoes: g.opcoes.filter((o) => o.nome.trim()).map((o) => ({ ...o, nome: o.nome.trim() })) }))
    .filter((g) => g.nome || g.opcoes.length > 0);
}
