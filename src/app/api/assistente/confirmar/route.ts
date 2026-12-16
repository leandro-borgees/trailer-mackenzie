import { NextResponse } from "next/server";
import { acessoAssistente } from "@/lib/assistente/acesso";
import { ErroAcao, preparar } from "@/lib/assistente/acoes";
import { lerAcao } from "@/lib/assistente/token";
import { createServiceRoleClient } from "@/lib/supabase/service-role";

// O toque em "Confirmar". É o único caminho que grava uma ação sensível do Assistente.
export async function POST(request: Request) {
  const corpo = (await request.json().catch(() => ({}))) as { slug?: unknown; token?: unknown };
  const acesso = await acessoAssistente(corpo.slug);
  if ("erro" in acesso) return acesso.erro;
  const { ctx } = acesso;
  const nao = (status: number, error: string) => NextResponse.json({ error }, { status });

  const acao = lerAcao(corpo.token);
  if (!acao || acao.userId !== ctx.userId || acao.lojaId !== ctx.lojaId) {
    return nao(400, "Esse cartão venceu ou não vale mais. Peça de novo.");
  }

  try {
    const p = await preparar(ctx, acao.tipo, acao.params as Record<string, unknown>);
    if (p.antes !== acao.antes) return nao(409, "Isso mudou depois que eu te mostrei o cartão. Peça de novo pra eu ver os valores de agora.");

    // uso único: a chave primária decide quem chega primeiro num toque duplo
    const { error } = await createServiceRoleClient().from("agente_confirmacoes").insert({ id: acao.id, loja_id: ctx.lojaId, user_id: ctx.userId });
    if (error?.code === "23505") return nao(409, "Esse cartão já foi confirmado.");
    if (error) throw error;

    return NextResponse.json({ feito: await p.aplicar() });
  } catch (e) {
    if (e instanceof ErroAcao) return nao(422, e.message);
    console.error("[assistente] falha ao confirmar", e);
    return nao(500, "Não consegui gravar. Confira no painel antes de tentar de novo.");
  }
}
