// Clientes que vieram de integrações (iFood, 99Food…): não têm conta aqui, então são
// reconhecidos pelo id que a plataforma manda (ou pelo nome). Ver migration
// 2026-09-30_clientes_externos.sql.
import { modoDemo, vazia } from "@/lib/mock/demo/modo";
export interface ClienteExterno {
  origem: string;
  chave: string;
  nome: string;
  celular: string | null;
  pedidos: number;
  total_gasto: number;
  primeiro_pedido_em: string;
  ultimo_pedido_em: string;
}

export async function getClientesExternos(lojaId: string): Promise<ClienteExterno[]> {
  if (modoDemo) return vazia(lojaId) ? [] : (await import("@/lib/mock/demo/gestao")).demoClientesExternos;
  const { createClient } = await import("@/lib/supabase/server");
  const supabase = await createClient();

  const { data, error } = await supabase.rpc("clientes_externos", { p_loja_id: lojaId });
  if (error) {
    // a tela de Clientes não deve cair por causa disso
    console.error("clientes_externos:", error.message);
    return [];
  }
  return ((data ?? []) as Array<Omit<ClienteExterno, "pedidos" | "total_gasto"> & { pedidos: number | string; total_gasto: number | string }>)
    .map((c) => ({ ...c, pedidos: Number(c.pedidos), total_gasto: Number(c.total_gasto) }))
    .sort((a, b) => b.ultimo_pedido_em.localeCompare(a.ultimo_pedido_em));
}
