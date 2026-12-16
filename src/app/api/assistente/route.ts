import { NextResponse } from "next/server";
import { acessoAssistente, registrarTokens, reservarUso } from "@/lib/assistente/acesso";
import { rodarAgente, type MensagemChat } from "@/lib/assistente/agente";

export const maxDuration = 120;

// Uma mensagem do lojista pro Assistente. O histórico vem do client só como texto; o que pode
// ser feito é decidido aqui (loja pelo slug + sessão), nunca pelo conteúdo da conversa.
export async function POST(request: Request) {
  const corpo = (await request.json().catch(() => ({}))) as { slug?: unknown; mensagens?: unknown };
  const acesso = await acessoAssistente(corpo.slug);
  if ("erro" in acesso) return acesso.erro;

  let historico = (Array.isArray(corpo.mensagens) ? (corpo.mensagens as MensagemChat[]) : [])
    .filter((m) => m && (m.de === "lojista" || m.de === "assistente") && typeof m.texto === "string" && m.texto.trim())
    .slice(-20)
    .map((m) => ({ de: m.de, texto: m.texto.slice(0, 4000) }));
  while (historico.length > 0 && historico[0].de !== "lojista") historico = historico.slice(1);
  if (historico.length === 0 || historico[historico.length - 1].de !== "lojista") {
    return NextResponse.json({ error: "Mensagem vazia." }, { status: 400 });
  }

  const uso = await reservarUso(acesso.ctx.lojaId, acesso.ctx.userId, "mensagem");
  if (uso === null) return NextResponse.json({ error: "O limite de mensagens de hoje acabou. Amanhã volta." }, { status: 429 });

  const agora = new Date().toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "full", timeStyle: "short" }) + " (horário de Brasília)";
  const r = await rodarAgente(acesso.ctx, historico, agora);
  await registrarTokens(uso, r.tokensEntrada, r.tokensSaida);
  return NextResponse.json({ texto: r.texto, feitos: r.feitos, propostas: r.propostas });
}
