import { modoDemo, vazia } from "@/lib/mock/demo/modo";
import { lerSemCobertura } from "@/lib/pedidos/sem-cobertura";
import type { PedidoComItens, PedidoAdmin, PedidoItem, StatusPedido } from "@/lib/types";
import { idsDeClientes, montarPedidosAdmin } from "@/lib/pedidos/montar-admin";

interface PedidoRow {
  id: string;
  cliente_id: string | null;
  status: StatusPedido;
  valor_total: number;
  pagamento_gateway: string;
  pagamento_metodo: "pix" | "debito" | "credito" | "dinheiro" | "fiado" | "misto" | import("@/lib/pagamento/na-entrega").FormaNaEntrega | null;
  pagamento_referencia: string | null;
  criado_em: string;
  atualizado_em: string;
  pedido_itens?: PedidoItem[];
}

export async function getPedidoComItens(id: string): Promise<PedidoComItens | null> {
  if (modoDemo) return (await import("@/lib/mock/demo/pedidos")).demoPedidosDoCliente().find((p) => p.id === id) ?? null;
  const { createClient } = await import("@/lib/supabase/server");
  const supabase = await createClient();

  const [{ data: pedido, error }, { data: itens, error: erroItens }] = await Promise.all([
    supabase.from("pedidos").select("*").eq("id", id).maybeSingle(),
    supabase.from("pedido_itens").select("*").eq("pedido_id", id),
  ]);
  if (error) throw error;
  if (!pedido) return null;
  if (erroItens) throw erroItens;

  return { ...pedido, itens: itens ?? [] };
}

export async function getPedidosDoCliente(clienteId: string, lojaId: string): Promise<PedidoComItens[]> {
  if (modoDemo) return vazia(lojaId) ? [] : (await import("@/lib/mock/demo/pedidos")).demoPedidosDoCliente();
  const { createClient } = await import("@/lib/supabase/server");
  const supabase = await createClient();

  const { data, error } = await supabase
    .from("pedidos")
    .select("*, pedido_itens(*)")
    .eq("cliente_id", clienteId)
    .eq("loja_id", lojaId)
    .order("criado_em", { ascending: false });
  if (error) throw error;

  return (data as PedidoRow[] | null ?? []).map((p) => ({ ...p, itens: p.pedido_itens ?? [] }));
}

export async function getPedidosAdmin(lojaId: string): Promise<PedidoAdmin[]> {
  if (modoDemo) return vazia(lojaId) ? [] : (await import("@/lib/mock/demo/pedidos")).demoPedidos();
  const { createClient } = await import("@/lib/supabase/server");
  const supabase = await createClient();

  // vw_pedidos_admin é uma view (só pedidos já pagos) — busca em passos
  // separados em vez de nested select, pra não depender de como o PostgREST
  // infere relacionamentos através de uma view.
  const { data: pedidos, error } = await supabase
    .from("vw_pedidos_admin")
    .select("*")
    .eq("loja_id", lojaId)
    .order("criado_em", { ascending: false });
  if (error) throw error;
  if (!pedidos || pedidos.length === 0) return [];

  const ids = pedidos.map((p) => p.id);
  const clienteIds = idsDeClientes(pedidos);

  const [{ data: itens, error: erroItens }, { data: perfis, error: erroPerfis }, { data: pendencias }, semCobertura] = await Promise.all([
    supabase.from("pedido_itens").select("*").in("pedido_id", ids),
    clienteIds.length
      ? supabase.from("perfis").select("id, nome, sobrenome, celular").in("id", clienteIds)
      : Promise.resolve({ data: [], error: null }),
    // pendência de estoque é informação extra: se a leitura falhar, a fila segue sem ela
    supabase.from("estoque_sem_vinculo").select("pedido_id, nome").in("pedido_id", ids).is("resolvido_em", null),
    lerSemCobertura(supabase, ids),
  ]);
  if (erroItens) throw erroItens;
  if (erroPerfis) throw erroPerfis;

  return montarPedidosAdmin(pedidos, itens ?? [], perfis ?? [], (pendencias ?? []) as { pedido_id: string; nome: string }[], semCobertura);
}

/** Leitura das telas Produção, Entregas e Ocorrências: ativos e os dos últimos 30 dias,
 * paginada (o PostgREST corta em 1000 linhas, o que sumiria com itens sem aviso). */
export async function getPedidosOperacao(lojaId: string): Promise<PedidoAdmin[]> {
  if (modoDemo) return getPedidosAdmin(lojaId);
  const { createClient } = await import("@/lib/supabase/server");
  const supabase = await createClient();
  const desde = new Date(Date.now() - 30 * 86_400_000).toISOString();
  const PAGINA = 1000;

  const pedidos: Parameters<typeof montarPedidosAdmin>[0] = [];
  for (let de = 0; ; de += PAGINA) {
    const { data, error } = await supabase
      .from("vw_pedidos_admin")
      .select("*")
      .eq("loja_id", lojaId)
      .or(`status.in.(recebido,em_preparo,finalizado),criado_em.gte.${desde}`)
      .order("criado_em", { ascending: false })
      .range(de, de + PAGINA - 1);
    if (error) throw error;
    pedidos.push(...(data ?? []));
    if ((data ?? []).length < PAGINA) break;
  }

  const itens: PedidoItem[] = [];
  const perfis: Parameters<typeof montarPedidosAdmin>[2] = [];
  const pendencias: { pedido_id: string; nome: string }[] = [];
  for (let i = 0; i < pedidos.length; i += 100) {
    const lote = pedidos.slice(i, i + 100);
    const ids = lote.map((p) => p.id);
    const clientes = idsDeClientes(lote);
    for (let de = 0; ; de += PAGINA) {
      const { data, error } = await supabase.from("pedido_itens").select("*").in("pedido_id", ids).order("id").range(de, de + PAGINA - 1);
      if (error) throw error;
      itens.push(...(data ?? []));
      if ((data ?? []).length < PAGINA) break;
    }
    const [perfisLote, semVinculo] = await Promise.all([
      clientes.length ? supabase.from("perfis").select("id, nome, sobrenome, celular").in("id", clientes) : Promise.resolve({ data: [], error: null }),
      supabase.from("estoque_sem_vinculo").select("pedido_id, nome").in("pedido_id", ids).is("resolvido_em", null),
    ]);
    if (perfisLote.error) throw perfisLote.error;
    perfis.push(...(perfisLote.data ?? []));
    pendencias.push(...((semVinculo.data ?? []) as { pedido_id: string; nome: string }[]));
  }
  const semCobertura = await lerSemCobertura(supabase, pedidos.map((p) => p.id));
  return montarPedidosAdmin(pedidos, itens, perfis, pendencias, semCobertura);
}
