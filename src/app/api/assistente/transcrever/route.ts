import { NextResponse } from "next/server";
import { acessoAssistente, reservarUso } from "@/lib/assistente/acesso";

export const maxDuration = 60;

// O Claude não recebe áudio: o áudio vira texto aqui e o texto segue pro Assistente. Nada é guardado.
export async function POST(request: Request) {
  const nao = (status: number, error: string) => NextResponse.json({ error }, { status });
  const form = await request.formData().catch(() => null);
  if (!form) return nao(400, "Áudio não recebido.");
  const acesso = await acessoAssistente(form.get("slug"));
  if ("erro" in acesso) return acesso.erro;

  const chave = process.env.OPENAI_API_KEY;
  if (!chave) return nao(501, "O áudio ainda não está ligado. Escreva a mensagem.");
  const audio = form.get("audio");
  if (!(audio instanceof File) || audio.size === 0) return nao(400, "Áudio não recebido.");
  if (audio.size > 4 * 1024 * 1024) return nao(413, "Áudio muito longo. Fale em até 2 minutos.");

  if ((await reservarUso(acesso.ctx.lojaId, acesso.ctx.userId, "audio")) === null) {
    return nao(429, "O limite de áudios de hoje acabou. Amanhã volta.");
  }

  const tipo = audio.type.split(";")[0];
  const extensao = ({ "audio/webm": "webm", "audio/mp4": "m4a", "audio/ogg": "ogg", "audio/mpeg": "mp3", "audio/wav": "wav" } as Record<string, string>)[tipo] ?? "webm";
  const envio = new FormData();
  envio.append("file", audio, `audio.${extensao}`);
  envio.append("model", process.env.ASSISTENTE_MODELO_AUDIO || "gpt-4o-mini-transcribe");
  envio.append("language", "pt");

  try {
    const r = await fetch(`${process.env.OPENAI_BASE_URL || "https://api.openai.com/v1"}/audio/transcriptions`, {
      method: "POST",
      headers: { Authorization: `Bearer ${chave}` },
      body: envio,
      signal: AbortSignal.timeout(45_000),
    });
    if (!r.ok) {
      console.error("[assistente] transcrição falhou", r.status, (await r.text()).slice(0, 300));
      return nao(502, "Não consegui ouvir o áudio agora. Tente de novo ou escreva.");
    }
    const { text } = (await r.json()) as { text?: string };
    if (!text?.trim()) return nao(422, "Não entendi nada nesse áudio. Tente de novo.");
    return NextResponse.json({ texto: text.trim() });
  } catch (e) {
    console.error("[assistente] transcrição falhou", e);
    return nao(502, "Não consegui ouvir o áudio agora. Tente de novo ou escreva.");
  }
}
