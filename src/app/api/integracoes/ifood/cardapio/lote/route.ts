import { NextResponse } from "next/server";
import { exigirAdminDaLoja } from "@/lib/ifood/permissao";
import { ErroIfood } from "@/lib/ifood/config";
import { MENSAGEM_MODULO_INDISPONIVEL, moduloIfoodAtivo } from "@/lib/ifood/modulos";
import { traduzirErroIfood } from "@/lib/ifood/erros-catalogo";
import { atualizarProdutosEmLote, type PedidoLote } from "@/lib/ifood/preco-item";

const MAX_PRODUTOS = 2000;

/** Preço e/ou disponibilidade de vários produtos no iFood de uma vez (lote do iFood, acompanhado até terminar). */
export async function POST(request: Request) {
  if (!moduloIfoodAtivo("catalog")) return NextResponse.json({ error: MENSAGEM_MODULO_INDISPONIVEL }, { status: 403 });
  const { lojaId, mudancas } = await request.json().catch(() => ({}));
  const negado = await exigirAdminDaLoja(lojaId);
  if (negado) return negado;
  if (!Array.isArray(mudancas) || mudancas.length === 0 || mudancas.length > MAX_PRODUTOS) return NextResponse.json({ error: "Informe de 1 a 2000 produtos." }, { status: 400 });
  const pedidos: PedidoLote[] = [];
  for (const x of mudancas) {
    if (typeof x?.produtoId !== "string" || (x.preco !== undefined && typeof x.preco !== "number") || (x.disponivel !== undefined && typeof x.disponivel !== "boolean") || (x.preco === undefined && x.disponivel === undefined)) {
      return NextResponse.json({ error: "Mudança inválida." }, { status: 400 });
    }
    pedidos.push({ produtoId: x.produtoId, preco: x.preco, disponivel: x.disponivel });
  }
  try {
    const r = await atualizarProdutosEmLote(lojaId, pedidos);
    return NextResponse.json({ ok: true, ...r });
  } catch (e) {
    if (e instanceof ErroIfood && e.statusOrigem === undefined) return NextResponse.json({ error: e.message }, { status: e.status });
    if (e instanceof Error && /maior que zero|demorou/.test(e.message)) return NextResponse.json({ error: e.message }, { status: 422 });
    const t = traduzirErroIfood(e, "a atualização");
    if (t) return NextResponse.json({ error: t.mensagem }, { status: t.status });
    console.error("[ifood] lote falhou", e);
    return NextResponse.json({ error: "Não foi possível atualizar em lote agora. Tente de novo." }, { status: 502 });
  }
}
