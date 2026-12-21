import { NextResponse } from "next/server";
import { exigirAdminDaLoja } from "@/lib/ifood/permissao";
import { ErroIfood } from "@/lib/ifood/config";
import { MENSAGEM_MODULO_INDISPONIVEL, moduloIfoodAtivo } from "@/lib/ifood/modulos";
import { publicarProduto } from "@/lib/ifood/publicar-item";
import { traduzirErroIfood } from "@/lib/ifood/erros-catalogo";
import { lerCanais, lerHorarios } from "@/lib/ifood/canais-entrada";

/** "Enviar ao iFood": cria ou atualiza UM produto no catálogo da conta fonte. Só por clique do lojista. A loja vem
 * do corpo mas só vale se o usuário logado administra ela; o produto é conferido contra essa loja no servidor. */
export async function POST(request: Request) {
  if (!moduloIfoodAtivo("catalog")) return NextResponse.json({ error: MENSAGEM_MODULO_INDISPONIVEL }, { status: 403 });
  const { lojaId, produtoId, canais, horarios } = await request.json().catch(() => ({}));
  const negado = await exigirAdminDaLoja(lojaId);
  if (negado) return negado;
  if (typeof produtoId !== "string" || !produtoId) return NextResponse.json({ error: "Produto não informado." }, { status: 400 });

  const lidos = lerCanais(canais);
  if (!lidos) return NextResponse.json({ error: "Canal inválido." }, { status: 400 });
  const horariosLidos = lerHorarios(horarios);
  if (!horariosLidos) return NextResponse.json({ error: "Horário inválido." }, { status: 400 });
  try {
    const r = await publicarProduto(lojaId, produtoId, lidos, horariosLidos);
    return NextResponse.json({ ok: true, itemId: r.itemId, criado: r.criado });
  } catch (e) {
    if (e instanceof ErroIfood && e.statusOrigem === undefined) return NextResponse.json({ error: e.message }, { status: e.status });
    const t = traduzirErroIfood(e, "o produto");
    if (t) return NextResponse.json({ error: t.mensagem }, { status: t.status });
    if (e instanceof Error && /precisa|passa de|maior que zero|mais de uma vez|HH:mm|ao menos um dia/.test(e.message)) return NextResponse.json({ error: e.message }, { status: 422 });
    console.error("[ifood] enviar produto falhou", e);
    return NextResponse.json({ error: "Não foi possível enviar ao iFood agora." }, { status: 500 });
  }
}
