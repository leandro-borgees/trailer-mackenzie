/** Contas da tela de Caixa, em centavos. O banco refaz tudo: aqui é só o que se mostra. */
export type Forma = "dinheiro" | "pix" | "debito" | "credito" | "fiado";
export const FORMAS: Record<Forma, string> = { dinheiro: "Dinheiro", pix: "Pix", debito: "Débito", credito: "Crédito", fiado: "Fiado" };
export type Movimento = { id: string; tipo: "venda" | "sangria" | "suprimento" | "recebimento_fiado" | "estorno"; forma: Forma; valor: number; motivo: string | null; criado_em: string };

const c = (v: number) => Math.round(v * 100);
export const somar = (valores: number[]) => valores.reduce((s, v) => s + c(v), 0) / 100;
export const dinheiroNaGaveta = (inicial: number, movimentos: Movimento[]) => somar([inicial, ...movimentos.filter((m) => m.forma === "dinheiro").map((m) => m.valor)]);
export const porForma = (movimentos: Movimento[]) =>
  (["dinheiro", "pix", "debito", "credito"] as Forma[]).map((f) => ({ forma: f, valor: somar(movimentos.filter((m) => m.forma === f && (m.tipo === "venda" || m.tipo === "estorno" || m.tipo === "recebimento_fiado")).map((m) => m.valor)) }));

/** Uma forma só, ou duas: o resto do total vai na segunda. null = o valor da primeira não faz sentido. */
export function dividir(total: number, primeira: Forma, valorPrimeira: number | null, segunda: Forma | null): { forma: Forma; valor: number }[] | null {
  if (!segunda) return [{ forma: primeira, valor: total }];
  const resto = c(total) - c(valorPrimeira ?? 0);
  if (!valorPrimeira || valorPrimeira <= 0 || resto <= 0 || segunda === primeira) return null;
  return [{ forma: primeira, valor: c(valorPrimeira) / 100 }, { forma: segunda, valor: resto / 100 }];
}
