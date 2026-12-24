/** Mesma regra da função cupom_aplicar no banco (em centavos): não soma com promoção, não vale no frete, nunca zera o pedido. */
/** `codigo` presente = cupom digitado (função cupom_codigo_aplicar); `percentual` = `valor` é a porcentagem. */
export type Cupom = { id: string; valor: number; minimo: number; expira_em: string; codigo?: string; percentual?: boolean };
export type LinhaCupom = { preco: number; emPromocao: boolean; quantidade: number };

export function descontoDoCupom(cupom: Cupom, itens: LinhaCupom[], totalComTaxa: number): number {
  const c = (v: number) => Math.round(v * 100);
  const base = itens.filter((i) => !i.emPromocao).reduce((s, i) => s + c(i.preco) * i.quantidade, 0);
  if (base < c(cupom.minimo)) return 0;
  const cheio = cupom.percentual ? Math.round((base * cupom.valor) / 100) : c(cupom.valor);
  return Math.max(0, Math.min(cheio, base, c(totalComTaxa) - 100)) / 100;
}
