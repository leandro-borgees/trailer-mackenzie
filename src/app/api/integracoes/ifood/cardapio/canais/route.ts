import { NextResponse } from "next/server";
import { exigirAdminDaLoja } from "@/lib/ifood/permissao";
import { ErroIfood } from "@/lib/ifood/config";
import { MENSAGEM_MODULO_INDISPONIVEL, moduloIfoodAtivo } from "@/lib/ifood/modulos";
import { definirPrecoStatusPorCanal } from "@/lib/ifood/preco-item";
import { traduzirErroIfood } from "@/lib/ifood/erros-catalogo";
import { lerCanais } from "@/lib/ifood/canais-entrada";

/** Preço e/ou status por canal para um produto que já está no iFood. */
export async function POST(request: Request) {
  if (!moduloIfoodAtivo("catalog")) return NextResponse.json({ error: MENSAGEM_MODULO_INDISPONIVEL }, { status: 403 });
  const { lojaId, produtoId, canais } = await request.json().catch(() => ({}));
  const negado = await exigirAdminDaLoja(lojaId);
  if (negado) return negado;
  if (typeof produtoId !== "string") return NextResponse.json({ error: "Requisição inválida." }, { status: 400 });
  const lista = lerCanais(canais);
  if (!lista || lista.length === 0) return NextResponse.json({ error: "Canal inválido." }, { status: 400 });
  try {
    await definirPrecoStatusPorCanal(lojaId, produtoId, lista);
    return NextResponse.json({ ok: true });
  } catch (e) {
    if (e instanceof ErroIfood && e.statusOrigem === undefined) return NextResponse.json({ error: e.message }, { status: e.status });
    if (e instanceof Error && /maior que zero/.test(e.message)) return NextResponse.json({ error: e.message }, { status: 422 });
    const t = traduzirErroIfood(e, "a mudança");
    if (t) return NextResponse.json({ error: t.mensagem }, { status: t.status });
    console.error("[ifood] canais falhou", e);
    return NextResponse.json({ error: "Não foi possível atualizar os canais agora. Tente de novo." }, { status: 502 });
  }
}
