// Só servidor. O cliente não lê a regra nem os pedidos já contados (RLS): a conta é feita aqui,
// sempre com o id da sessão. Mesmo filtro do gatilho `_fidelidade_ao_retirar`.
import { modoDemo } from "@/lib/mock/demo/modo";
import { createServiceRoleClient } from "@/lib/supabase/service-role";

export interface Progresso {
  pedidos: number;
  dias: number;
  valor: number;
  /** null = visitante sem login */
  faltam: number | null;
}

export const faltamPara = (pedidos: number, feitos: number) => Math.max(1, pedidos - feitos);

/** null = sem programa ligado (ou sem a tabela / chave de servidor). */
export async function getProgresso(lojaId: string, clienteId: string | null): Promise<Progresso | null> {
  if (modoDemo) return { pedidos: 5, dias: 30, valor: 25, faltam: clienteId ? 2 : null };
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return null;
  try {
    const db = createServiceRoleClient();
    const { data: r, error } = await db.from("fidelidade_regras").select("ativa, ativa_desde, pedidos, dias, valor").eq("loja_id", lojaId).maybeSingle();
    if (error || !r?.ativa) return null;
    const base = { pedidos: r.pedidos as number, dias: r.dias as number, valor: Number(r.valor) };
    if (!clienteId) return { ...base, faltam: null };
    const desde = new Date(Math.max(Date.now() - base.dias * 86_400_000, Date.parse(r.ativa_desde))).toISOString();
    const retirados = await db.from("pedidos").select("id").eq("loja_id", lojaId).eq("cliente_id", clienteId).eq("status", "retirado").gte("criado_em", desde).limit(200);
    if (retirados.error) return null;
    const ids = retirados.data.map((p) => p.id as string);
    const contados = ids.length ? await db.from("fidelidade_contados").select("pedido_id").in("pedido_id", ids) : { data: [], error: null };
    if (contados.error) return null;
    return { ...base, faltam: faltamPara(base.pedidos, ids.length - (contados.data?.length ?? 0)) };
  } catch (e) {
    console.error("fidelidade:", e);
    return null;
  }
}
