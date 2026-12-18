import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { exigirAdminDaLoja } from "@/lib/ifood/permissao";
import { agirPorEstoque, listarPublicadosSemEstoque } from "@/lib/integracoes/pausas";

/** Itens sem estoque publicados em contas (listar) e pausa/reativação por falta de estoque, com resultado por conta. */
export async function POST(request: Request) {
  const { lojaId, produtoId, acao } = await request.json().catch(() => ({}));
  const negado = await exigirAdminDaLoja(lojaId);
  if (negado) return negado;
  if (acao === "listar") return NextResponse.json({ itens: (await listarPublicadosSemEstoque(lojaId)) ?? [] });
  if ((acao !== "pausar" && acao !== "reativar") || typeof produtoId !== "string") return NextResponse.json({ error: "Requisição inválida." }, { status: 400 });
  const { data: { user } } = await (await createClient()).auth.getUser();
  try {
    const r = await agirPorEstoque(lojaId, produtoId, acao, user!.id);
    if (typeof r === "string") return NextResponse.json({ error: r }, { status: 409 });
    return NextResponse.json({ contas: r });
  } catch (e) {
    console.error("[estoque] marketplace", e);
    return NextResponse.json({ error: "Não foi possível falar com o marketplace agora." }, { status: 502 });
  }
}
