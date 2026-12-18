import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createServiceRoleClient } from "@/lib/supabase/service-role";
import { exigirAdminDaLoja } from "@/lib/ifood/permissao";
import { ErroIfood } from "@/lib/ifood/config";
import { MENSAGEM_MODULO_INDISPONIVEL, moduloIfoodAtivo } from "@/lib/ifood/modulos";
import { previaTroca } from "@/lib/ifood/trocar-fonte";
import { contasCatalogo } from "@/lib/ifood/importar-cardapio";

/** acao "previa": o que muda ao trocar a fonte (nada é gravado). acao "trocar": troca atômica, só se a fonte ainda
 * for a que o operador viu (`esperadaId`); duas trocas simultâneas: uma vence, a outra recebe 409. */
export async function POST(request: Request) {
  if (!moduloIfoodAtivo("catalog")) return NextResponse.json({ error: MENSAGEM_MODULO_INDISPONIVEL }, { status: 403 });
  const { lojaId, acao, novaId, esperadaId } = await request.json().catch(() => ({}));
  const negado = await exigirAdminDaLoja(lojaId);
  if (negado) return negado;
  if (typeof novaId !== "string") return NextResponse.json({ error: "Conta não informada." }, { status: 400 });

  try {
    if (acao === "previa") return NextResponse.json(await previaTroca(lojaId, novaId));
    if (acao !== "trocar") return NextResponse.json({ error: "Ação inválida." }, { status: 400 });
    const contas = await contasCatalogo(lojaId);
    if (!contas.some((c) => c.id === novaId)) return NextResponse.json({ error: "Essa conta não pode ser fonte (precisa estar conectada ao iFood)." }, { status: 409 });
    const { data: { user } } = await (await createClient()).auth.getUser();
    const { data, error } = await createServiceRoleClient().rpc("integracao_definir_fonte_catalogo", {
      p_loja_id: lojaId,
      p_nova: novaId,
      p_esperada: typeof esperadaId === "string" ? esperadaId : null,
      p_usuario: user?.id ?? null,
    });
    if (error) {
      if (error.message.includes("fonte_mudou")) return NextResponse.json({ error: "A fonte foi alterada por outra pessoa. Recarregue a tela e confira." }, { status: 409 });
      if (error.message.includes("conexao_nao_pode_ser_fonte")) return NextResponse.json({ error: "Essa conta não pode ser fonte." }, { status: 409 });
      throw error;
    }
    return NextResponse.json(data);
  } catch (e) {
    const status = e instanceof ErroIfood ? e.status : 500;
    if (!(e instanceof ErroIfood)) console.error("[ifood] fonte do catalogo", e);
    return NextResponse.json({ error: e instanceof ErroIfood ? e.message : "Não foi possível concluir." }, { status });
  }
}
