import { NextResponse } from "next/server";
import { exigirAdminDaLoja } from "@/lib/ifood/permissao";
import { ErroIfood } from "@/lib/ifood/config";
import { MENSAGEM_MODULO_INDISPONIVEL, moduloIfoodAtivo } from "@/lib/ifood/modulos";
import { definirPrecoStatusPorCanal } from "@/lib/ifood/preco-item";
import type { CanalParaIfood, ContextoIfood } from "@/lib/ifood/catalogo-escrita";

const CONTEXTOS: ContextoIfood[] = ["DEFAULT", "WHITELABEL", "INDOOR"];

/** Preço e/ou status por canal para um produto que já está no iFood. */
export async function POST(request: Request) {
  if (!moduloIfoodAtivo("catalog")) return NextResponse.json({ error: MENSAGEM_MODULO_INDISPONIVEL }, { status: 403 });
  const { lojaId, produtoId, canais } = await request.json().catch(() => ({}));
  const negado = await exigirAdminDaLoja(lojaId);
  if (negado) return negado;
  if (typeof produtoId !== "string" || !Array.isArray(canais)) return NextResponse.json({ error: "Requisição inválida." }, { status: 400 });
  const lista: CanalParaIfood[] = [];
  for (const c of canais) {
    if (!CONTEXTOS.includes(c?.contexto) || (c.preco !== undefined && typeof c.preco !== "number") || (c.disponivel !== undefined && typeof c.disponivel !== "boolean")) {
      return NextResponse.json({ error: "Canal inválido." }, { status: 400 });
    }
    lista.push({ contexto: c.contexto, preco: c.preco, disponivel: c.disponivel });
  }
  try {
    await definirPrecoStatusPorCanal(lojaId, produtoId, lista);
    return NextResponse.json({ ok: true });
  } catch (e) {
    if (e instanceof ErroIfood && e.statusOrigem === undefined) return NextResponse.json({ error: e.message }, { status: e.status });
    if (e instanceof Error && /maior que zero/.test(e.message)) return NextResponse.json({ error: e.message }, { status: 422 });
    const recusado = e instanceof ErroIfood && (e.statusOrigem ?? 0) >= 400 && (e.statusOrigem ?? 0) < 500;
    console.error("[ifood] canais falhou", e);
    return NextResponse.json({ error: recusado ? `O iFood recusou a mudança.${(e as ErroIfood).detalhe?.message ? ` ${(e as ErroIfood).detalhe?.message}` : ""}` : "O iFood não respondeu agora. Tente de novo." }, { status: recusado ? 422 : 502 });
  }
}
