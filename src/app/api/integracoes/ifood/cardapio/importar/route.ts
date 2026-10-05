import { NextResponse } from "next/server";
import { exigirAdminDaLoja } from "@/lib/ifood/permissao";
import { importarCardapio } from "@/lib/ifood/importar-cardapio";
import { ErroIfood } from "@/lib/ifood/config";
import { MENSAGEM_MODULO_INDISPONIVEL, moduloIfoodAtivo } from "@/lib/ifood/modulos";

/** Importa o cardápio do iFood pra loja. Produto novo entra inativo. */
export async function POST(request: Request) {
  if (!moduloIfoodAtivo("catalog")) return NextResponse.json({ error: MENSAGEM_MODULO_INDISPONIVEL }, { status: 403 });
  const { lojaId } = await request.json().catch(() => ({}));
  const negado = await exigirAdminDaLoja(lojaId);
  if (negado) return negado;

  try {
    return NextResponse.json(await importarCardapio(lojaId));
  } catch (e) {
    const status = e instanceof ErroIfood ? e.status : 500;
    const mensagem = e instanceof ErroIfood ? e.message : "Não foi possível importar o cardápio.";
    if (!(e instanceof ErroIfood)) console.error("[ifood] importar cardapio", e);
    return NextResponse.json({ error: mensagem }, { status });
  }
}
