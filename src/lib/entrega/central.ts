// Puro: o que a Central de entregas mostra. Atrasada = o horário prometido ao cliente passou
// (`pronto_estimado_em`, que na entrega do site já inclui o tempo de estrada, ou o horário agendado
// do canal) e a entrega ainda não terminou. Atrasada se sobrepõe às outras contagens.
import { etapaDoPedido } from "@/lib/pedidos/quadro";
import { modalidade } from "@/lib/pedidos/expedicao";
import type { PedidoAdmin } from "@/lib/types";

export type SituacaoEntrega = "preparo" | "coleta" | "rota";

export interface EntregaAtiva {
  pedido: PedidoAdmin;
  situacao: SituacaoEntrega;
  /** horário prometido em ms, quando existe */
  prazo: number | null;
  atrasadaMin: number;
}

export function prazoDaEntrega(p: PedidoAdmin): number | null {
  const iso = p.origem_dados?.agendado_para || p.pronto_estimado_em;
  const t = iso ? Date.parse(iso) : NaN;
  return Number.isFinite(t) ? t : null;
}

/** Ativas agora: prontas, na rua, e as em preparo que já estouraram o prazo. Ordem: atrasadas (mais
 * antigas primeiro), depois aguardando coleta, depois em rota. */
export function entregasAtivas(pedidos: PedidoAdmin[], agora: number): EntregaAtiva[] {
  const saida: EntregaAtiva[] = [];
  for (const pedido of pedidos) {
    if (modalidade(pedido) === "retirada") continue;
    const etapa = etapaDoPedido(pedido);
    const situacao = etapa === "pronto" ? "coleta" : etapa === "entrega" ? "rota" : etapa === "preparo" ? "preparo" : null;
    if (!situacao) continue;
    const prazo = prazoDaEntrega(pedido);
    const atrasadaMin = prazo !== null && agora > prazo ? Math.max(1, Math.round((agora - prazo) / 60_000)) : 0;
    if (situacao === "preparo" && !atrasadaMin) continue;
    saida.push({ pedido, situacao, prazo, atrasadaMin });
  }
  const peso = (e: EntregaAtiva) => (e.atrasadaMin ? 0 : e.situacao === "coleta" ? 1 : 2);
  return saida.sort((a, b) => peso(a) - peso(b) || (a.prazo ?? Infinity) - (b.prazo ?? Infinity) || a.pedido.criado_em.localeCompare(b.pedido.criado_em));
}
