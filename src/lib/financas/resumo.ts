// Ajustes vindos de extrato entram no Resumo por canal SEM mexer no bruto, nas taxas nem nos cancelados, para nunca contar duas vezes:
//  - só lançamentos do tipo "ajuste" (taxa e estorno do extrato já aparecem como taxa do gateway e como cancelado nos pedidos);
//  - cada lançamento ativo uma vez só (id), mesmo que o extrato tenha sido reenviado;
//  - pela data do lançamento (data em que o ajuste ocorreu), não pela data da venda;
//  - lançamento desfeito não entra.
import type { OrigemExtrato, TipoLancamento } from "./extrato";

export interface AjusteExtrato {
  id: string;
  origem: OrigemExtrato;
  tipo: TipoLancamento;
  valorCentavos: number;
  data: string;
  desfeito?: boolean;
}

export function chaveDaOrigem(origem: OrigemExtrato): string {
  if (origem === "ifood") return "ifood|";
  if (origem === "99food") return "99food|";
  if (origem === "banco") return "banco|";
  return `proprio|${origem}`;
}

export function somarAjustes(lancamentos: AjusteExtrato[], de: string, ate: string): Map<string, { centavos: number; linhas: number }> {
  const vistos = new Set<string>();
  const out = new Map<string, { centavos: number; linhas: number }>();
  for (const l of lancamentos) {
    if (l.tipo !== "ajuste" || l.desfeito || vistos.has(l.id)) continue;
    if (l.data < de || l.data > ate) continue;
    vistos.add(l.id);
    const k = chaveDaOrigem(l.origem);
    const atual = out.get(k) ?? { centavos: 0, linhas: 0 };
    out.set(k, { centavos: atual.centavos + l.valorCentavos, linhas: atual.linhas + 1 });
  }
  return out;
}
