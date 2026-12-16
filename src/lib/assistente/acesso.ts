// Quem pode usar o Assistente, em qual loja. Só servidor.
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createServiceRoleClient } from "@/lib/supabase/service-role";

export function assistenteLigado(slug: string): boolean {
  if (!process.env.ANTHROPIC_API_KEY) return false;
  return (process.env.ASSISTENTE_LOJAS ?? "").split(",").some((s) => s.trim() !== "" && s.trim() === slug);
}

/** Resolve a loja pelo slug e confere sessão + admin. Devolve a resposta de erro pronta se não puder. */
export async function acessoAssistente(slug: unknown) {
  const nao = (status: number, error: string) => ({ erro: NextResponse.json({ error }, { status }) });
  if (typeof slug !== "string" || !assistenteLigado(slug)) return nao(404, "Assistente não disponível nesta loja.");

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return nao(401, "Sua sessão acabou. Entre de novo.");

  const { data: loja } = await supabase.from("lojas").select("id").eq("slug", slug).maybeSingle();
  if (!loja) return nao(404, "Loja não encontrada.");
  const { data: souAdmin } = await supabase.rpc("is_admin_da_loja", { p_loja_id: loja.id });
  if (!souAdmin) return nao(403, "Acesso negado.");

  return { ctx: { supabase, lojaId: loja.id as string, userId: user.id } };
}

/** Reserva uma mensagem no teto diário da loja. null = estourou o teto. Devolve o id da linha de uso. */
export async function reservarUso(lojaId: string, userId: string, tipo: "mensagem" | "audio"): Promise<number | null> {
  const admin = createServiceRoleClient();
  const limite = Number(process.env.ASSISTENTE_LIMITE_DIA) || 150;
  const desde = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const { count, error } = await admin
    .from("agente_uso")
    .select("id", { count: "exact", head: true })
    .eq("loja_id", lojaId)
    .eq("tipo", tipo)
    .gte("criado_em", desde);
  if (error) throw error;
  if ((count ?? 0) >= limite) return null;
  const { data, error: erroInsert } = await admin
    .from("agente_uso")
    .insert({ loja_id: lojaId, user_id: userId, tipo })
    .select("id")
    .single();
  if (erroInsert) throw erroInsert;
  return data.id as number;
}

export async function registrarTokens(id: number, entrada: number, saida: number): Promise<void> {
  const { error } = await createServiceRoleClient()
    .from("agente_uso")
    .update({ tokens_entrada: entrada, tokens_saida: saida })
    .eq("id", id);
  if (error) console.error("[assistente] não gravou tokens", error.message);
}
