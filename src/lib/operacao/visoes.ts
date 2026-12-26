// Recortes da operação (Produção, Entregas, Ocorrências, curva ABC). Puro: sem banco.
import { numeroCurto } from "@/lib/pedidos/codigo";
import type { PedidoAdmin, PedidoItem } from "@/lib/types";

export interface Tempos {
  mediana: number | null;
  p90: number | null;
  /** pedidos que têm os dois horários / pedidos considerados */
  amostra: number;
  total: number;
}

/** Minutos entre dois horários gravados. Sem um deles, o pedido fica fora da amostra (nunca vira zero). */
export function tempos(pares: [string | null | undefined, string | null | undefined][]): Tempos {
  const min = pares
    .flatMap(([a, b]) => (a && b ? [(Date.parse(b) - Date.parse(a)) / 60_000] : []))
    .filter((m) => Number.isFinite(m) && m >= 0)
    .sort((a, b) => a - b);
  const em = (q: number) => (min.length ? Math.round(min[Math.max(0, Math.ceil(q * min.length) - 1)]) : null);
  return { mediana: em(0.5), p90: em(0.9), amostra: min.length, total: pares.length };
}

export interface ItemProducao {
  chave: string;
  nome: string;
  detalhes: string[];
  quantidade: number;
  pedidos: string[];
}

/** Soma os itens iguais (mesmo produto, tamanho, adicionais e observação). Variações nunca se misturam. */
export function itensAPreparar(pedidos: { id: string; itens: PedidoItem[] }[]): ItemProducao[] {
  const mapa = new Map<string, ItemProducao>();
  for (const p of pedidos) {
    for (const i of p.itens) {
      const detalhes = [
        ...(i.opcoes ?? []).map((o) => `${o.quantidade > 1 ? `${o.quantidade}× ` : ""}${o.nome}`).sort(),
        ...(i.observacoes?.trim() ? [`Obs.: ${i.observacoes.trim()}`] : []),
      ];
      const nome = i.tamanho_nome ? `${i.nome_produto_no_momento} (${i.tamanho_nome})` : i.nome_produto_no_momento;
      const chave = JSON.stringify([nome, detalhes]);
      const atual = mapa.get(chave) ?? { chave, nome, detalhes, quantidade: 0, pedidos: [] };
      atual.quantidade += i.quantidade;
      if (!atual.pedidos.includes(p.id)) atual.pedidos.push(p.id);
      mapa.set(chave, atual);
    }
  }
  return [...mapa.values()].sort((a, b) => b.quantidade - a.quantidade || a.nome.localeCompare(b.nome, "pt-BR"));
}

export interface LinhaAbc {
  nome: string;
  quantidade: number;
  receita: number;
  participacao: number;
  acumulado: number;
  classe: "A" | "B" | "C";
}

/** Curva ABC por receita: A = até 80% do acumulado, B = até 95%, C = o resto. */
export function curvaAbc(produtos: { nome: string; quantidade: number; receita: number }[]): LinhaAbc[] {
  const total = produtos.reduce((s, p) => s + p.receita, 0);
  let soma = 0;
  return [...produtos]
    .sort((a, b) => b.receita - a.receita)
    .map((p) => {
      // a classe olha o acumulado ANTES do item, para o primeiro ser sempre A
      const antes = total ? soma / total : 1;
      soma += p.receita;
      return {
        ...p,
        participacao: total ? p.receita / total : 0,
        acumulado: total ? soma / total : 0,
        classe: antes < 0.8 ? "A" : antes < 0.95 ? "B" : "C",
      };
    });
}

export const numeroDoPedido = (p: Pick<PedidoAdmin, "id" | "numero" | "origem" | "origem_codigo">) => `#${numeroCurto(p)}`;
