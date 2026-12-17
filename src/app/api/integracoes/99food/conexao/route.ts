import { NextResponse } from "next/server";
import { createServiceRoleClient } from "@/lib/supabase/service-role";
import { exigirAdminDaLoja } from "@/lib/ifood/permissao";
import { loja99Liberada } from "@/lib/99food/config";
import { Erro99, postComToken, tokenDaLoja } from "@/lib/99food/client";

/** acao: "conectar" (confere o vínculo na 99Food), "desconectar" ou "auto" (liga/desliga o aceite automático). */
export async function POST(request: Request) {
  const { lojaId, acao, valor } = await request.json().catch(() => ({}));
  const negado = await exigirAdminDaLoja(lojaId);
  if (negado) return negado;

  const supabase = createServiceRoleClient();
  const { data: loja } = await supabase.from("lojas").select("slug").eq("id", lojaId).maybeSingle();
  if (!loja || !loja99Liberada(loja.slug)) {
    return NextResponse.json({ error: "A 99Food ainda não está liberada para esta loja." }, { status: 403 });
  }

  const agora = new Date().toISOString();
  if (acao === "conectar") {
    try {
      await tokenDaLoja(lojaId, true);
      // loja de teste aceita só pela API (no modo misto o app do lojista precisa estar online).
      // Melhor esforço: dá pra trocar no portal da 99Food.
      if (loja.slug === "loja-teste") {
        await postComToken(lojaId, "/v1/shop/shop/setconfirmmethod", { order_confirm_method: 2 }).catch(() => null);
      }
    } catch (e) {
      return NextResponse.json({ error: e instanceof Erro99 ? e.message : "Não foi possível falar com a 99Food." }, { status: 502 });
    }
    const { error } = await supabase
      .from("loja_integracoes")
      .upsert({ loja_id: lojaId, provedor: "99food", status: "conectada", ultimo_erro: null, atualizado_em: agora }, { onConflict: "loja_id,provedor" });
    if (error) return NextResponse.json({ error: "Não foi possível salvar a conexão." }, { status: 500 });
  } else if (acao === "desconectar" || (acao === "auto" && typeof valor === "boolean")) {
    const mudanca = acao === "auto" ? { auto_confirmar: valor } : { status: "desconectada" };
    const { error } = await supabase
      .from("loja_integracoes")
      .update({ ...mudanca, atualizado_em: agora })
      .eq("loja_id", lojaId)
      .eq("provedor", "99food");
    if (error) return NextResponse.json({ error: "Não foi possível salvar." }, { status: 500 });
  } else {
    return NextResponse.json({ error: "Requisição inválida." }, { status: 400 });
  }
  return NextResponse.json({ ok: true });
}
