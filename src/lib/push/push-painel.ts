"use client";

// Aviso de pedido novo no aparelho do lojista. "Ligado" = existe linha deste aparelho, usuário e loja.
// A inscrição do navegador é dividida com os avisos do cliente: aqui nunca se cancela, só se apaga a linha.
import { inscricaoExistente, obterInscricao } from "./push-client";

async function banco() {
  const { createClient } = await import("@/lib/supabase/client");
  const supabase = createClient();
  const { data } = await supabase.auth.getUser();
  return { supabase, usuario: data.user?.id ?? null };
}

export async function ativarAvisosPainel(lojaId: string): Promise<void> {
  const inscricao = await obterInscricao();
  const json = inscricao.toJSON();
  const { supabase, usuario } = await banco();
  if (!usuario) throw new Error("É necessário estar logado.");
  const { error } = await supabase.from("push_inscricoes_painel").upsert(
    { loja_id: lojaId, user_id: usuario, endpoint: inscricao.endpoint, p256dh: json.keys!.p256dh, auth: json.keys!.auth },
    { onConflict: "user_id,loja_id,endpoint" },
  );
  if (error) throw new Error("Não deu pra ligar os avisos. Tente de novo.");
}

export async function desativarAvisosPainel(lojaId: string): Promise<void> {
  const inscricao = await inscricaoExistente();
  if (!inscricao) return;
  const { supabase, usuario } = await banco();
  if (!usuario) return;
  const { error } = await supabase.from("push_inscricoes_painel").delete().eq("user_id", usuario).eq("loja_id", lojaId).eq("endpoint", inscricao.endpoint);
  if (error) throw new Error("Não deu pra desligar os avisos. Tente de novo.");
}

export async function avisosPainelAtivos(lojaId: string): Promise<boolean> {
  const inscricao = await inscricaoExistente();
  if (!inscricao) return false;
  const { supabase, usuario } = await banco();
  if (!usuario) return false;
  const { count } = await supabase
    .from("push_inscricoes_painel")
    .select("id", { head: true, count: "exact" })
    .eq("user_id", usuario)
    .eq("loja_id", lojaId)
    .eq("endpoint", inscricao.endpoint);
  return (count ?? 0) > 0;
}

/** Chamada no "Sair", antes do signOut: este aparelho deixa de receber pedidos da conta. Nunca lança. */
export async function removerAparelhoDoPainel(): Promise<void> {
  try {
    const inscricao = await inscricaoExistente();
    if (!inscricao) return;
    const { supabase, usuario } = await banco();
    if (usuario) await supabase.from("push_inscricoes_painel").delete().eq("user_id", usuario).eq("endpoint", inscricao.endpoint);
  } catch (e) {
    console.error("[push] não consegui remover o aparelho", e);
  }
}
