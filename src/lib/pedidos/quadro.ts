// Puro: regras do quadro de Pedidos da Gestão (etapa, ordem, busca, "Precisa de atenção").
import { duracao } from "@/lib/format";
import type { Disputa, PedidoAdmin } from "@/lib/types";

export type Etapa = "novos" | "preparo" | "pronto" | "entrega";

type Etapavel = Pick<PedidoAdmin, "status" | "tipo_entrega" | "origem" | "origem_dados" | "entrega_status"> &
  Partial<Pick<PedidoAdmin, "saiu_em" | "entrega_dados" | "recebimento_pendente">>;

/** Saída registrada pela loja ou confirmada pelo canal (`saiu_em`). Entregador definido não conta. */
function saiu(p: Etapavel): boolean {
  const daLoja = p.tipo_entrega === "entrega" || (p.origem_dados?.tipo === "entrega" && p.origem_dados?.entregue_por === "MERCHANT");
  if (daLoja && p.entrega_status === "a_caminho") return true;
  return !!p.saiu_em && (p.tipo_entrega === "entrega" || p.origem_dados?.tipo === "entrega");
}

/** Coluna do quadro. null = fora da fila (concluído, cancelado ou sem pagamento).
 * Pedido pago já entra em preparo. Ficam em "novos" os que esperam aceite: 99Food manual e a pagar na entrega.
 * Nos demais, "recebido" é status antigo e conta como em preparo. */
export function etapaDoPedido(p: Etapavel): Etapa | null {
  // 99Food com aceite manual: fica em "novos" até alguém aceitar.
  if (p.status === "recebido" && (p.origem === "99food" || p.recebimento_pendente)) return "novos";
  if (p.status === "em_preparo" || p.status === "recebido") return "preparo";
  if (p.status === "finalizado") return saiu(p) ? "entrega" : "pronto";
  return null;
}

/** Entrega pronta esperando alguém levar: motoboy da loja ou entregador do marketplace.
 * Retirada pelo cliente no balcão não conta. */
export function aguardandoColeta(p: Etapavel): boolean {
  return etapaDoPedido(p) === "pronto" && (p.tipo_entrega === "entrega" || p.origem_dados?.tipo === "entrega");
}

/** Prazo real da etapa (ms). Só o preparo tem prazo confiável no banco. */
export function prazoDoPedido(p: PedidoAdmin): number | null {
  if (etapaDoPedido(p) !== "preparo") return null;
  const iso = p.origem_dados?.agendado_para || p.pronto_estimado_em;
  if (!iso) return null;
  const t = new Date(iso).getTime();
  return Number.isFinite(t) ? t : null;
}

/** Disputa primeiro, depois o prazo mais curto, depois (sem prazo) a ordem de chegada. */
export function ordenarEtapa(lista: PedidoAdmin[], disputas: Disputa[]): PedidoAdmin[] {
  const comDisputa = new Map(disputas.map((d) => [d.pedido_id, d.expira_em ? new Date(d.expira_em).getTime() : Infinity]));
  const chave = (p: PedidoAdmin): [number, number] => {
    const d = comDisputa.get(p.id);
    if (d !== undefined) return [0, d];
    const prazo = prazoDoPedido(p);
    if (prazo !== null) return [1, prazo];
    return [2, new Date(p.criado_em).getTime()];
  };
  return [...lista].sort((a, b) => {
    const [ga, va] = chave(a);
    const [gb, vb] = chave(b);
    return ga - gb || (va === vb ? 0 : va < vb ? -1 : 1);
  });
}

const normalizar = (t: string) =>
  t
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .trim();

/** Busca por código interno (começo do id), código do marketplace ou nome do cliente. Aceita "#". */
export function combinaBusca(p: Pick<PedidoAdmin, "id" | "numero" | "origem_codigo" | "cliente_nome">, busca: string): boolean {
  let q = normalizar(busca);
  if (!q) return true;
  if (normalizar(p.cliente_nome).includes(q)) return true;
  q = q.replace(/^(ifood|99food|keeta)\s*/, "").replace(/#/g, "").trim();
  if (!q) return false;
  return p.id.toLowerCase().startsWith(q) || String(p.numero ?? "") === q || normalizar(p.origem_codigo ?? "").includes(q);
}

/** Ids de falhas que perderam a validade: o pedido saiu da fila ou mudou de estado
 * (ex.: outro operador avançou) desde que a ação falhou. */
export function falhasObsoletas(
  falhas: Record<string, { status: string; entrega_status?: string | null }>,
  pedidos: PedidoAdmin[],
): string[] {
  const porId = new Map(pedidos.map((p) => [p.id, p]));
  return Object.entries(falhas)
    .filter(([id, antes]) => {
      const p = porId.get(id);
      return !p || !etapaDoPedido(p) || p.status !== antes.status || (p.entrega_status ?? null) !== (antes.entrega_status ?? null);
    })
    .map(([id]) => id);
}

export const MARGEM_PERTO_DO_PRAZO_MS = 5 * 60_000;

export interface ItemAtencao {
  pedidoId: string;
  tipo: "falha" | "disputa" | "atrasado" | "perto";
  motivo: string;
}

const minutos = (ms: number) => Math.max(1, Math.round(ms / 60_000));

/** Ocorrências que pedem ação agora, da mais grave pra menos grave. */
export function itensDeAtencao(
  pedidos: PedidoAdmin[],
  disputas: Disputa[],
  falhas: Record<string, string>,
  agora: number,
): ItemAtencao[] {
  const saida: ItemAtencao[] = [];
  const porId = new Map(pedidos.map((p) => [p.id, p]));
  for (const [id, erro] of Object.entries(falhas)) {
    if (porId.has(id)) saida.push({ pedidoId: id, tipo: "falha", motivo: erro });
  }
  for (const d of disputas) {
    if (!d.pedido_id || !porId.has(d.pedido_id)) continue;
    let prazo = "sem prazo informado";
    if (d.expira_em) {
      const resta = new Date(d.expira_em).getTime() - agora;
      prazo = resta <= 0 ? "prazo esgotado" : `responder em ${minutos(resta)} min`;
    }
    saida.push({ pedidoId: d.pedido_id, tipo: "disputa", motivo: `Cancelamento pedido pelo cliente, ${prazo}` });
  }
  const comPrazo = pedidos
    .map((p) => ({ p, prazo: prazoDoPedido(p) }))
    .filter((x): x is { p: PedidoAdmin; prazo: number } => x.prazo !== null)
    .sort((a, b) => a.prazo - b.prazo);
  for (const { p, prazo } of comPrazo) {
    if (agora > prazo) saida.push({ pedidoId: p.id, tipo: "atrasado", motivo: `Atrasado ${duracao(minutos(agora - prazo))}` });
    else if (prazo - agora <= MARGEM_PERTO_DO_PRAZO_MS) saida.push({ pedidoId: p.id, tipo: "perto", motivo: `Vence em ${minutos(prazo - agora)} min` });
  }
  return saida;
}

// Reconhecimento pelo nome do item: serve pro cardápio próprio e pro iFood.
const BEBIDAS = /\b(refrigerantes?|refri|coca(-| )?cola|coca|guarana|fanta|sprite|pepsi|sucos?|agua|cervejas?|chopp?|h2oh|energetico|cha gelado|lata)\b/;
const SOBREMESAS = /\b(sobremesas?|brownies?|pudim|sorvetes?|acai|milk ?shakes?|brigadeiros?|mousses?|churros?|petit gateau|cookies?)\b/;

/** "Conferir 2 bebidas e 1 sobremesa", ou null. Só lembrete de embalagem. */
export function lembreteEmbalagem(p: Pick<PedidoAdmin, "itens">): string | null {
  let bebidas = 0;
  let sobremesas = 0;
  for (const item of p.itens) {
    const nome = normalizar(item.nome_produto_no_momento);
    if (SOBREMESAS.test(nome)) sobremesas += item.quantidade;
    else if (BEBIDAS.test(nome)) bebidas += item.quantidade;
    for (const o of item.opcoes ?? []) {
      const op = normalizar(o.nome);
      const qtd = o.quantidade * item.quantidade;
      if (/^sem\b/.test(op)) continue;
      if (SOBREMESAS.test(op)) sobremesas += qtd;
      else if (BEBIDAS.test(op)) bebidas += qtd;
    }
  }
  const partes: string[] = [];
  if (bebidas) partes.push(`${bebidas} ${bebidas === 1 ? "bebida" : "bebidas"}`);
  if (sobremesas) partes.push(`${sobremesas} ${sobremesas === 1 ? "sobremesa" : "sobremesas"}`);
  return partes.length ? `Conferir ${partes.join(" e ")}` : null;
}

export type Novidade = "chegou" | "mudou";

/** Entre duas leituras da fila: quem apareceu e quem trocou de etapa (id → etapa). */
export function novidades(antes: Map<string, Etapa | null>, depois: Map<string, Etapa | null>): Map<string, Novidade> {
  const saida = new Map<string, Novidade>();
  depois.forEach((etapa, id) => {
    if (!etapa) return;
    if (!antes.has(id)) saida.set(id, "chegou");
    else if (antes.get(id) !== etapa) saida.set(id, "mudou");
  });
  return saida;
}
