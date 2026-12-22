// Registro estruturado das operações do Shipping (critério de homologação: log com orderId/horário/status, taxa de sucesso e
// latência). Melhor esforço: NUNCA lança nem atrasa o fluxo que chamou. Só servidor.
import { createServiceRoleClient } from "@/lib/supabase/service-role";

export interface OperacaoShipping {
  lojaId: string;
  pedidoId: string;
  shipId?: string | null;
  operacao: string;
  statusHttp: number;
  duracaoMs: number;
  erro?: string | null;
}

export async function registrarOperacaoShipping(o: OperacaoShipping): Promise<void> {
  try {
    const ok = o.statusHttp < 400;
    console.log("[ifood-shipping]", JSON.stringify({ operacao: o.operacao, pedidoId: o.pedidoId, shipId: o.shipId ?? null, ok, status: o.statusHttp, ms: o.duracaoMs }));
    await createServiceRoleClient().from("ifood_shipping_operacoes").insert({
      loja_id: o.lojaId,
      pedido_id: o.pedidoId,
      ship_id: o.shipId ?? null,
      operacao: o.operacao,
      ok,
      status_http: o.statusHttp,
      duracao_ms: Math.max(0, Math.round(o.duracaoMs)),
      erro: ok ? null : (o.erro ?? "").slice(0, 300) || null,
    });
  } catch (e) {
    console.error("[ifood-shipping] não foi possível registrar a operação", e instanceof Error ? e.message : e);
  }
}

/** Resumo para o painel: por operação, total, taxa de sucesso e latência (mediana e p95) nas últimas `horas`. */
export function resumirOperacoes(linhas: { operacao: string; ok: boolean; duracao_ms: number }[]) {
  const porOp = new Map<string, { ok: number; falhas: number; ms: number[] }>();
  for (const l of linhas) {
    const g = porOp.get(l.operacao) ?? { ok: 0, falhas: 0, ms: [] };
    if (l.ok) g.ok++;
    else g.falhas++;
    g.ms.push(l.duracao_ms);
    porOp.set(l.operacao, g);
  }
  const pct = (v: number[], p: number) => {
    const s = [...v].sort((a, b) => a - b);
    return s.length ? s[Math.min(s.length - 1, Math.ceil(p * s.length) - 1)] : 0;
  };
  return [...porOp.entries()].map(([operacao, g]) => {
    const total = g.ok + g.falhas;
    return { operacao, total, ok: g.ok, falhas: g.falhas, taxaErro: total ? g.falhas / total : 0, medianaMs: pct(g.ms, 0.5), p95Ms: pct(g.ms, 0.95) };
  });
}
