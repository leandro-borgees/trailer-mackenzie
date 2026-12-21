import { NextResponse } from "next/server";
import { exigirAdminDaLoja } from "@/lib/ifood/permissao";
import { ErroIfood } from "@/lib/ifood/config";
import { MENSAGEM_MODULO_INDISPONIVEL, moduloIfoodAtivo } from "@/lib/ifood/modulos";
import { lerCardapioDoIfood } from "@/lib/ifood/ler-cardapio";

/** Catálogos e itens que estão no iFood agora (GET /catalogs e categorias com itens), para o lojista conferir. Só leitura. */
export async function POST(request: Request) {
  if (!moduloIfoodAtivo("catalog")) return NextResponse.json({ error: MENSAGEM_MODULO_INDISPONIVEL }, { status: 403 });
  const { lojaId } = await request.json().catch(() => ({}));
  const negado = await exigirAdminDaLoja(lojaId);
  if (negado) return negado;
  try {
    return NextResponse.json(await lerCardapioDoIfood(lojaId));
  } catch (e) {
    if (e instanceof ErroIfood && e.statusOrigem === undefined) return NextResponse.json({ error: e.message }, { status: e.status });
    console.error("[ifood] ler cardápio falhou", e);
    return NextResponse.json({ error: "Não foi possível ler o cardápio do iFood agora." }, { status: 502 });
  }
}
