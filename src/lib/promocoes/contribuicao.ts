// Contribuição = o que sobra do preço depois dos custos variáveis. Tudo em centavos inteiros.
import { paraCentavos } from "./preco";

export type OrigemValor = "cadastrado" | "estimativa";
export type Custo = { valor: number; origem: OrigemValor } | null; // null = desconhecido, nunca vira zero

export interface CustosItem {
  insumos: Custo;
  /** opcionais: só entram quando informados */
  embalagem: Custo;
  outros: Custo;
  /** taxa de pagamento em % do preço; "incluida" = já está dentro dos custos acima */
  taxa: { modo: "incluida" } | { modo: "percentual"; valor: number; origem: OrigemValor } | null;
}

export interface Unitario {
  preco: number;
  custos: number;
  taxa: number;
  contribuicao: number;
  /** contribuição / preço, em %; null com preço zero */
  margem: number | null;
}

export type Faltando = "insumos" | "taxa";

export function faltando(c: CustosItem): Faltando[] {
  const f: Faltando[] = [];
  if (!c.insumos) f.push("insumos");
  if (!c.taxa) f.push("taxa");
  return f;
}

export function usaEstimativa(c: CustosItem): boolean {
  return [c.insumos, c.embalagem, c.outros].some((x) => x?.origem === "estimativa") || (c.taxa?.modo === "percentual" && c.taxa.origem === "estimativa");
}

export function unitario(precoCentavos: number, c: CustosItem): Unitario | null {
  if (!c.insumos || !c.taxa) return null;
  const custos = [c.insumos, c.embalagem, c.outros].reduce((s, x) => s + (x ? paraCentavos(x.valor) : 0), 0);
  const taxa = c.taxa.modo === "incluida" ? 0 : Math.round((precoCentavos * Math.round(c.taxa.valor * 100)) / 10000);
  const contribuicao = precoCentavos - custos - taxa;
  return { preco: precoCentavos, custos, taxa, contribuicao, margem: precoCentavos > 0 ? (contribuicao / precoCentavos) * 100 : null };
}

export type Empate =
  | { tipo: "sem_referencia" }
  | { tipo: "referencia_nao_positiva" }
  | { tipo: "nao_recupera" }
  | { tipo: "ok"; unidades: number; aumento: number };

export function empate(antes: Unitario, depois: Unitario, referencia: number | null): Empate {
  if (referencia === null || !Number.isInteger(referencia) || referencia <= 0) return { tipo: "sem_referencia" };
  if (antes.contribuicao <= 0) return { tipo: "referencia_nao_positiva" };
  if (depois.contribuicao <= 0) return { tipo: "nao_recupera" };
  const total = antes.contribuicao * referencia;
  const unidades = Math.ceil(total / depois.contribuicao);
  return { tipo: "ok", unidades, aumento: ((unidades - referencia) / referencia) * 100 };
}
