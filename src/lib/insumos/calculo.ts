// Ficha técnica: unidades, consumo, capacidade e custo. Puro (sem banco). A reserva e a baixa de verdade
// acontecem no banco (migration 2026-12-22) com a mesma regra; aqui é o que o painel mostra.
//
// Regra da ficha:
//   * linha sem tamanho e sem opção = ficha base do produto;
//   * se o tamanho vendido tem linhas próprias, elas SUBSTITUEM a base (nunca somam);
//   * linha de opção (adicional) SOMA por unidade do adicional escolhido.

export type UnidadeBase = "g" | "ml" | "un";
export type Unidade = "g" | "kg" | "ml" | "L" | "un";

const FATOR: Record<Unidade, { base: UnidadeBase; fator: number }> = {
  g: { base: "g", fator: 1 },
  kg: { base: "g", fator: 1000 },
  ml: { base: "ml", fator: 1 },
  L: { base: "ml", fator: 1000 },
  un: { base: "un", fator: 1 },
};

export const UNIDADES: Record<UnidadeBase, Unidade[]> = { g: ["g", "kg"], ml: ["ml", "L"], un: ["un"] };
export const ROTULO_BASE: Record<UnidadeBase, string> = { g: "Peso (g, kg)", ml: "Volume (mL, L)", un: "Unidades" };
export const simbolo = (u: Unidade) => (u === "ml" ? "mL" : u === "un" ? "un." : u);

const arred3 = (n: number) => Math.round(n * 1000) / 1000;

/** Converte para a unidade base do ingrediente, ou null se as unidades não são compatíveis. */
export function paraBase(quantidade: number, unidade: Unidade, base: UnidadeBase): number | null {
  const u = FATOR[unidade];
  if (!u || u.base !== base || !Number.isFinite(quantidade)) return null;
  return arred3(quantidade * u.fator);
}

/** "1,5" ou "1.500,25" -> número. null se vazio ou inválido. */
export function lerNumero(texto: string): number | null {
  const t = texto.trim().replace(/[R$\s]/g, "");
  if (!t) return null;
  const n = Number(t.includes(",") ? t.replace(/\./g, "").replace(",", ".") : t);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

export function formatarQtd(valorBase: number, base: UnidadeBase): string {
  return `${valorBase.toLocaleString("pt-BR", { maximumFractionDigits: 3 })} ${simbolo(base as Unidade)}`;
}

export interface Ingrediente {
  id: string;
  nome: string;
  base: UnidadeBase;
  saldo: number;
  reservado: number;
  minimo: number | null;
  /** R$ por unidade base; null = não informado (nunca vira zero) */
  custo: number | null;
}

export interface LinhaFicha {
  ingredienteId: string;
  /** null = ficha base */
  tamanhoId: string | null;
  /** preenchido = consumo do adicional */
  opcaoId: string | null;
  /** na unidade base do ingrediente */
  quantidade: number;
}

/** Linhas do produto vendido naquele tamanho, sem os adicionais. */
export function linhasDoTamanho(ficha: LinhaFicha[], tamanhoId: string | null): LinhaFicha[] {
  const base = ficha.filter((l) => !l.opcaoId);
  const proprias = tamanhoId ? base.filter((l) => l.tamanhoId === tamanhoId) : [];
  return proprias.length > 0 ? proprias : base.filter((l) => !l.tamanhoId);
}

export interface ItemVendido {
  quantidade: number;
  tamanhoId: string | null;
  opcoes: { id: string; quantidade: number }[];
  ficha: LinhaFicha[];
}

/** Consumo total por ingrediente de um carrinho: itens diferentes somam no mesmo saldo. */
export function consumoDoCarrinho(itens: ItemVendido[]): Map<string, number> {
  const total = new Map<string, number>();
  const soma = (id: string, q: number) => total.set(id, arred3((total.get(id) ?? 0) + q));
  for (const item of itens) {
    for (const l of linhasDoTamanho(item.ficha, item.tamanhoId)) soma(l.ingredienteId, l.quantidade * item.quantidade);
    for (const o of item.opcoes) {
      for (const l of item.ficha) if (l.opcaoId === o.id) soma(l.ingredienteId, l.quantidade * o.quantidade * item.quantidade);
    }
  }
  return total;
}

export const disponivel = (i: Pick<Ingrediente, "saldo" | "reservado">) => arred3(i.saldo - i.reservado);
export const estoqueBaixo = (i: Pick<Ingrediente, "saldo" | "reservado" | "minimo">) => disponivel(i) <= 0 || (i.minimo !== null && disponivel(i) < i.minimo);

export interface Capacidade {
  unidades: number;
  /** ingrediente que acaba primeiro */
  limitante: string;
}

/** Quantas unidades dá pra vender com o disponível de hoje; null = a ficha não exige nada. */
export function capacidade(linhas: LinhaFicha[], ingredientes: Map<string, Ingrediente>): Capacidade | null {
  const porIngrediente = new Map<string, number>();
  for (const l of linhas) porIngrediente.set(l.ingredienteId, (porIngrediente.get(l.ingredienteId) ?? 0) + l.quantidade);
  let menor: Capacidade | null = null;
  for (const [id, q] of porIngrediente) {
    const ing = ingredientes.get(id);
    if (!ing || !(q > 0)) continue;
    // em milésimos inteiros, pra 240 / 30 não virar 7,999…
    const unidades = Math.max(0, Math.floor(Math.round(disponivel(ing) * 1000) / Math.round(q * 1000)));
    if (!menor || unidades < menor.unidades) menor = { unidades, limitante: id };
  }
  return menor;
}

export interface CustoFicha {
  /** centavos, somando só os ingredientes com custo informado */
  centavos: number;
  /** nomes dos ingredientes sem custo: se houver, o total é parcial */
  semCusto: string[];
}

export function custoDaFicha(linhas: LinhaFicha[], ingredientes: Map<string, Ingrediente>): CustoFicha {
  let reais = 0;
  const semCusto = new Set<string>();
  for (const l of linhas) {
    const ing = ingredientes.get(l.ingredienteId);
    if (!ing) continue;
    if (ing.custo === null) semCusto.add(ing.nome);
    else reais += ing.custo * l.quantidade;
  }
  return { centavos: Math.round(reais * 100 + 1e-6), semCusto: [...semCusto] };
}
