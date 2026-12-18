import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { exigirAdminDaLoja } from "@/lib/ifood/permissao";
import { ErroConexao } from "@/lib/integracoes/conexoes";
import { removerVinculo, salvarVariacao, salvarVinculo } from "@/lib/integracoes/vinculos";

/** acao "salvar" (confirma o vínculo) ou "remover". Vale só para pedidos novos; o que já chegou não é reprocessado. */
export async function POST(request: Request) {
  const { lojaId, conexaoId, acao, itemExternoId, produtoId, alvo } = await request.json().catch(() => ({}));
  const negado = await exigirAdminDaLoja(lojaId);
  if (negado) return negado;
  if (typeof conexaoId !== "string" || typeof itemExternoId !== "string" || !itemExternoId) return NextResponse.json({ error: "Dados incompletos." }, { status: 400 });
  try {
    if (acao === "remover") await removerVinculo(lojaId, conexaoId, itemExternoId);
    else if (acao === "variacao" && typeof produtoId === "string" && (alvo === null || typeof alvo === "string")) {
      const { data: { user } } = await (await createClient()).auth.getUser();
      await salvarVariacao(lojaId, conexaoId, itemExternoId, produtoId, alvo, user?.id ?? null);
    } else if (acao === "salvar" && typeof produtoId === "string") {
      const { data: { user } } = await (await createClient()).auth.getUser();
      await salvarVinculo(lojaId, conexaoId, itemExternoId, produtoId, user?.id ?? null);
    } else return NextResponse.json({ error: "Ação inválida." }, { status: 400 });
    return NextResponse.json({ ok: true });
  } catch (e) {
    if (e instanceof ErroConexao) return NextResponse.json({ error: e.message }, { status: e.status });
    console.error("[vinculos]", e);
    return NextResponse.json({ error: e instanceof Error ? e.message : "Não foi possível salvar." }, { status: 500 });
  }
}
