// Quem entra num sorteio e com quantas chances. Puro: sem banco.

export type ModoChance = "cliente" | "pedido" | "valor";

export interface Regras {
  modo: ModoChance;
  /** pedido abaixo disto não conta (reais) */
  pedidoMinimo: number;
  /** modo "valor": uma chance a cada tantos reais somados no período */
  valorPorChance: number;
}

export interface PedidoSorteio {
  cliente_id: string | null;
  valor_total: number;
}

export interface Participante {
  clienteId: string;
  pedidos: number;
  total: number;
  chances: number;
}

/** Só pedido com conta no site entra: pedido de iFood ou 99Food não identifica a pessoa. */
export function participantes(pedidos: PedidoSorteio[], r: Regras): Participante[] {
  const por = new Map<string, { pedidos: number; centavos: number }>();
  for (const p of pedidos) {
    if (!p.cliente_id || p.valor_total < r.pedidoMinimo) continue;
    const c = por.get(p.cliente_id) ?? { pedidos: 0, centavos: 0 };
    c.pedidos += 1;
    c.centavos += Math.round(p.valor_total * 100);
    por.set(p.cliente_id, c);
  }
  return [...por]
    .map(([clienteId, c]) => {
      const faixa = Math.round(r.valorPorChance * 100);
      const chances = r.modo === "cliente" ? 1 : r.modo === "pedido" ? c.pedidos : faixa > 0 ? Math.floor(c.centavos / faixa) : 0;
      return { clienteId, pedidos: c.pedidos, total: c.centavos / 100, chances };
    })
    .filter((p) => p.chances > 0)
    .sort((a, b) => a.clienteId.localeCompare(b.clienteId));
}

export const totalChances = (lista: Participante[]) => lista.reduce((s, p) => s + p.chances, 0);

/** Dono da chance de número `numero` (de 1 até o total), na ordem da lista. */
export function donoDaChance(lista: Participante[], numero: number): Participante | null {
  let soma = 0;
  for (const p of lista) {
    soma += p.chances;
    if (numero >= 1 && numero <= soma) return p;
  }
  return null;
}
