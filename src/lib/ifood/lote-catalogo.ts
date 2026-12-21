// Atualização de preço e status em lote (PATCH /products/price e /products/status) e acompanhamento do `batchId`.
// Puro: a rede entra por `IoLote`. Itens são identificados pelo externalCode (`TRL-<id do produto>`).
import type { ContextoIfood, StatusIfood } from "./catalogo-escrita";
import { repetirSeTemporario } from "./repetir";

export interface MudancaLote {
  externalCode: string;
  preco?: number;
  disponivel?: boolean;
  /** vazio = o item todo; com canal = só aquele canal */
  contexto?: ContextoIfood;
}

interface LinhaPreco { externalCode: string; price: { value: number }; resources: ["ITEM"]; catalogContext?: ContextoIfood }
interface LinhaStatus { externalCode: string; status: StatusIfood; resources: ["ITEM"]; catalogContext?: ContextoIfood }

const dinheiro = (v: number) => Math.round(v * 100) / 100;
const chave = (m: MudancaLote) => `${m.externalCode}|${m.contexto ?? ""}`;

/** Divide as mudanças em linhas de preço e de status. A mesma chave (item + canal) aparece uma vez por campo: vale a última. */
export function montarLote(mudancas: MudancaLote[]): { precos: LinhaPreco[]; status: LinhaStatus[] } {
  const precos = new Map<string, LinhaPreco>();
  const status = new Map<string, LinhaStatus>();
  for (const m of mudancas) {
    const canal = m.contexto ? { catalogContext: m.contexto } : {};
    if (m.preco !== undefined) {
      if (!(m.preco > 0)) throw new Error("O preço precisa ser maior que zero.");
      precos.set(chave(m), { externalCode: m.externalCode, price: { value: dinheiro(m.preco) }, resources: ["ITEM"], ...canal });
    }
    if (m.disponivel !== undefined) status.set(chave(m), { externalCode: m.externalCode, status: m.disponivel ? "AVAILABLE" : "UNAVAILABLE", resources: ["ITEM"], ...canal });
  }
  return { precos: [...precos.values()], status: [...status.values()] };
}

export interface IoLote {
  enviar(rota: "price" | "status", corpo: unknown[]): Promise<{ batchId: string }>;
  consultar(batchId: string): Promise<{ batchStatus?: string; status?: string; results?: { resourceId?: string; result?: string }[] }>;
  esperar?(ms: number): Promise<void>;
}

const dormir = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const BLOCO = 500;

/** Consulta o lote até COMPLETED: espera curta que cresce (300 ms … 2 s), sem martelar a API. */
export async function aguardarLote(io: IoLote, batchId: string, opcoes: { limiteMs?: number } = {}): Promise<{ ok: number; falhas: number }> {
  const { limiteMs = 30_000 } = opcoes;
  const esperar = io.esperar ?? dormir;
  let gasto = 0;
  for (let n = 0; ; n++) {
    const r = await repetirSeTemporario(() => io.consultar(batchId), { esperar });
    if ((r.batchStatus ?? r.status) === "COMPLETED") {
      const itens = r.results ?? [];
      const ok = itens.filter((x) => x.result === "SUCCESS").length;
      return { ok, falhas: itens.length - ok };
    }
    const espera = Math.min(300 * 2 ** n, 2000);
    if (gasto + espera > limiteMs) throw new Error("O iFood demorou para concluir a atualização em lote. Confira o cardápio em instantes.");
    await esperar(espera);
    gasto += espera;
  }
}

export interface ResultadoLote {
  lotes: { rota: "price" | "status"; batchId: string; ok: number; falhas: number }[];
}

/** Envia preço e status em blocos de 500 e espera cada lote terminar. Erro 4xx sobe na hora (nunca repete). */
export async function atualizarEmLote(io: IoLote, mudancas: MudancaLote[]): Promise<ResultadoLote> {
  const { precos, status } = montarLote(mudancas);
  const lotes: ResultadoLote["lotes"] = [];
  for (const [rota, linhas] of [["price", precos], ["status", status]] as const) {
    for (let i = 0; i < linhas.length; i += BLOCO) {
      const bloco = linhas.slice(i, i + BLOCO);
      const { batchId } = await repetirSeTemporario(() => io.enviar(rota, bloco), { esperar: io.esperar });
      lotes.push({ rota, batchId, ...(await aguardarLote(io, batchId)) });
    }
  }
  return { lotes };
}
