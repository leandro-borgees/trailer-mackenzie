import { NextResponse } from "next/server";
import { exigirAdminDaLoja } from "@/lib/ifood/permissao";
import { previaImportacao } from "@/lib/ifood/importar-cardapio";
import { ErroIfood } from "@/lib/ifood/config";

/** Mostra o que a importação do cardápio do iFood faria, sem gravar nada. */
export async function POST(request: Request) {
  const { lojaId } = await request.json().catch(() => ({}));
  const negado = await exigirAdminDaLoja(lojaId);
  if (negado) return negado;

  try {
    return NextResponse.json(await previaImportacao(lojaId));
  } catch (e) {
    const status = e instanceof ErroIfood ? e.status : 500;
    const mensagem = e instanceof ErroIfood ? e.message : "Não foi possível ler o cardápio do iFood.";
    if (!(e instanceof ErroIfood)) console.error("[ifood] previa cardapio", e);
    return NextResponse.json({ error: mensagem }, { status });
  }
}
