// O que o topo do cardápio pode afirmar antes de saber o endereço.
import { minimoDaFaixa, type FaixaEntrega } from "./faixas";
import { formatMoney } from "@/lib/format";

export function textosDaEntrega(faixas: FaixaEntrega[], minimoGlobal: number): { taxa: string | null; minimo: string } {
  const taxas = faixas.map((f) => f.taxa);
  const taxa = !taxas.length
    ? null
    : Math.max(...taxas) === 0
      ? "Entrega grátis"
      : Math.min(...taxas) === 0
        ? "Entrega grátis em parte da área"
        : `Entrega a partir de ${formatMoney(Math.min(...taxas))}`;
  const minimos = new Set(faixas.length ? faixas.map((f) => minimoDaFaixa(f, minimoGlobal)) : [minimoGlobal]);
  const [unico] = minimos;
  return { taxa, minimo: minimos.size > 1 ? "Pedido mínimo varia pela distância" : unico > 0 ? `Pedido mínimo ${formatMoney(unico)}` : "Sem pedido mínimo" };
}
