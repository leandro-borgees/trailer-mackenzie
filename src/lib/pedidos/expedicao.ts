// Puro: regras da Expedição (modalidade, situação do pedido pronto, linha do tempo e estado do rastreio).
// Só `import type`: dá pra rodar com `node --experimental-strip-types`.
import type { PedidoAdmin } from "@/lib/types";

export type Modalidade = "retirada" | "propria" | "marketplace";

type P = Pick<PedidoAdmin, "status" | "tipo_entrega" | "origem" | "origem_dados" | "entrega_status"> &
  Partial<Pick<PedidoAdmin, "pronto_em" | "saiu_em" | "concluido_em" | "entrega_dados">>;

export function modalidade(p: Pick<P, "tipo_entrega" | "origem_dados">): Modalidade {
  if (p.tipo_entrega === "entrega") return "propria";
  if (p.origem_dados?.tipo !== "entrega") return "retirada";
  return p.origem_dados.entregue_por === "MERCHANT" ? "propria" : "marketplace";
}

const CANAL: Record<string, string> = { ifood: "iFood", "99food": "99Food", keeta: "Keeta" };
const canal = (p: Pick<P, "origem">) => CANAL[p.origem ?? ""] ?? "marketplace";

export function rotuloModalidade(p: P): string {
  const m = modalidade(p);
  if (m === "retirada") return "Retirada pelo cliente";
  return m === "propria" ? "Entrega própria" : `Entrega ${canal(p)}`;
}

export function responsavelDoPedido(p: P): string | null {
  return p.entrega_dados?.responsavel?.trim() || null;
}

/** Entrega da loja que passa por "Registrar saída". A 99Food com entrega da loja vai de pronto direto a entregue. */
export function temSaidaDaLoja(p: P): boolean {
  return modalidade(p) === "propria" && (p.tipo_entrega === "entrega" || p.origem === "ifood");
}

/** O pedido saiu: a loja registrou ou o canal confirmou. Ter entregador definido NÃO conta. */
export function saiu(p: P): boolean {
  if (modalidade(p) === "retirada") return false;
  return (modalidade(p) === "propria" && p.entrega_status === "a_caminho") || !!p.saiu_em;
}

/** O que um pedido em Prontos está esperando. */
export function situacaoPronto(p: P): string {
  const m = modalidade(p);
  if (m === "retirada") return "Aguardando cliente";
  if (m === "marketplace") return `Aguardando entregador do ${canal(p)}`;
  return responsavelDoPedido(p) ? "Aguardando coleta" : "Sem entregador";
}

/** O que a loja precisa saber quando o próximo passo não é (todo) dela. */
export function avisoDoCanal(p: P): string | null {
  const m = modalidade(p);
  if (m === "marketplace") {
    return p.origem === "ifood"
      ? "O entregador é do iFood. O pedido passa para Em entrega quando o iFood avisar que ele saiu. Problemas com o entregador se resolvem no Gestor de Pedidos do iFood."
      : `O entregador é da ${canal(p)}, que não avisa a coleta por aqui: o pedido fica em Prontos até ela informar a conclusão. Problemas com o entregador se resolvem no painel da ${canal(p)}.`;
  }
  if (m === "propria" && p.origem === "99food") return "Na 99Food a entrega da loja não tem etapa de saída: marque como entregue quando o pedido chegar ao cliente.";
  return null;
}

export interface Evento {
  id: "pronto" | "espera" | "saida" | "conclusao";
  titulo: string;
  /** ISO, ou null quando não há horário confiável. */
  quando: string | null;
  feito: boolean;
}

/** Sequência do pedido com os horários que o banco conhece. */
export function linhaDoTempo(p: P): Evento[] {
  const m = modalidade(p);
  const concluido = p.status === "retirado";
  const pronto = p.status === "finalizado" || concluido;
  const fora = saiu(p);
  const lista: Evento[] = [{ id: "pronto", titulo: "Pronto", quando: p.pronto_em ?? null, feito: pronto }];
  lista.push({
    id: "espera",
    titulo: pronto && !fora && !concluido ? situacaoPronto(p) : m === "retirada" ? "Aguardando cliente" : "Aguardando coleta",
    quando: null,
    feito: fora || concluido,
  });
  if (m !== "retirada" && (temSaidaDaLoja(p) || m === "marketplace")) {
    lista.push({ id: "saida", titulo: "Saiu para entrega", quando: p.saiu_em ?? null, feito: fora });
  }
  lista.push({ id: "conclusao", titulo: m === "retirada" ? "Retirado" : "Entregue", quando: p.concluido_em ?? null, feito: concluido });
  return lista;
}

/** Mesmo limite do acompanhamento do cliente (estimarChegada). */
export const POSICAO_ANTIGA_MS = 90_000;

export type EstadoRastreio = { tipo: "aguardando" } | { tipo: "atualizado" | "antigo"; quando: string };

export function estadoRastreio(atualizadoEm: string | null | undefined, agoraMs: number): EstadoRastreio {
  if (!atualizadoEm) return { tipo: "aguardando" };
  return { tipo: agoraMs - new Date(atualizadoEm).getTime() > POSICAO_ANTIGA_MS ? "antigo" : "atualizado", quando: atualizadoEm };
}
