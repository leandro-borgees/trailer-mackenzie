import { modoDemo, vazia } from "@/lib/mock/demo/modo";
export interface ClienteAdmin {
  cliente_id: string;
  pedidos: number;
  total_gasto: number;
  primeiro_pedido_em: string;
  ultimo_pedido_em: string;
}

// clientes_loja é mantida por trigger em pedidos (trg_sincroniza_cliente_e_transacao)
// — nunca escrita direto pela aplicação. E-mail não fica em `perfis` (só em
// auth.users): vem da RPC clientes_emails (uma consulta só, só pro admin da loja).
export async function getClientesAdmin(
  lojaId: string,
): Promise<(ClienteAdmin & { nome: string; celular: string; email: string | null })[]> {
  if (modoDemo) return vazia(lojaId) ? [] : (await import("@/lib/mock/demo/gestao")).demoClientes;
  const { createClient } = await import("@/lib/supabase/server");
  const supabase = await createClient();

  const { data: clientes, error } = await supabase
    .from("clientes_loja")
    .select("cliente_id, pedidos, total_gasto, primeiro_pedido_em, ultimo_pedido_em")
    .eq("loja_id", lojaId)
    .order("ultimo_pedido_em", { ascending: false });
  if (error) throw error;
  if (!clientes || clientes.length === 0) return [];

  const { data: perfis, error: erroPerfis } = await supabase
    .from("perfis")
    .select("id, nome, sobrenome, celular")
    .in("id", clientes.map((c) => c.cliente_id));
  if (erroPerfis) throw erroPerfis;

  const perfilPorId = new Map((perfis ?? []).map((p) => [p.id, p]));
  const emailPorId = await getEmailsPorId(supabase, lojaId, clientes.map((c) => c.cliente_id));

  return clientes.map((c) => {
    const perfil = perfilPorId.get(c.cliente_id);
    return {
      ...c,
      nome: perfil ? `${perfil.nome} ${perfil.sobrenome}` : "Cliente",
      celular: perfil?.celular ?? "",
      email: emailPorId.get(c.cliente_id) ?? null,
    };
  });
}

type SupabaseServidor = Awaited<ReturnType<typeof import("@/lib/supabase/server").createClient>>;

async function getEmailsPorId(supabase: SupabaseServidor, lojaId: string, ids: string[]): Promise<Map<string, string | null>> {
  const emailPorId = new Map<string, string | null>();

  // caminho normal: uma consulta só (migration 2026-09-30_clientes_emails)
  const { data, error } = await supabase.rpc("clientes_emails", { p_loja_id: lojaId });
  if (!error) {
    for (const r of (data ?? []) as { cliente_id: string; email: string | null }[]) emailPorId.set(r.cliente_id, r.email);
    return emailPorId;
  }
  console.error("clientes_emails:", error.message);

  // reserva (RPC ainda não aplicada no banco): uma chamada ao Auth por cliente, com a service_role.
  try {
    const { createServiceRoleClient } = await import("@/lib/supabase/service-role");
    const admin = createServiceRoleClient();
    await Promise.all(
      ids.map(async (id) => {
        const { data: u, error: e } = await admin.auth.admin.getUserById(id);
        if (!e) emailPorId.set(id, u.user?.email ?? null);
      }),
    );
  } catch (e) {
    // sem SUPABASE_SERVICE_ROLE_KEY (ex: ambiente local sem a chave) — segue sem e-mail.
    console.error("getEmailsPorId:", e);
  }
  return emailPorId;
}
