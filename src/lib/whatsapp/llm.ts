// Responses API da OpenAI, no padrão de src/lib/assistente. Só servidor.
import { modeloAudio, modeloBot } from "./config";
import type { Ferramenta } from "./ferramentas";

export type Item = { type?: string; [k: string]: unknown };

export interface RespostaModelo {
  status?: string;
  output?: Item[];
  usage?: { input_tokens?: number; output_tokens?: number };
}

export type Modelo = (p: { instrucoes: string; input: Item[]; ferramentas: Ferramenta[] }) => Promise<RespostaModelo>;

const base = () => process.env.OPENAI_BASE_URL || "https://api.openai.com/v1";

export const modeloOpenAI: Modelo = async ({ instrucoes, input, ferramentas }) => {
  for (let tentativa = 0; ; tentativa++) {
    try {
      const r = await fetch(`${base()}/responses`, {
        method: "POST",
        headers: { Authorization: `Bearer ${process.env.OPENAI_API_KEY}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          model: modeloBot(),
          store: false,
          reasoning: { effort: "low" },
          max_output_tokens: 4000,
          instructions: instrucoes,
          tools: ferramentas.map((f) => ({ type: "function", ...f, strict: false })),
          input,
        }),
        signal: AbortSignal.timeout(30_000),
      });
      if (r.ok) return (await r.json()) as RespostaModelo;
      const erro = new Error(`OpenAI ${r.status}: ${(await r.text()).slice(0, 300)}`);
      throw Object.assign(erro, { final: r.status !== 429 && r.status < 500 });
    } catch (e) {
      // uma nova tentativa só pra falha passageira; timeout não repete (o cliente está esperando)
      if (tentativa > 0 || (e as { final?: boolean }).final || (e as Error).name === "TimeoutError") throw e;
      await new Promise((ok) => setTimeout(ok, 800));
    }
  }
};

/** Áudio do WhatsApp vem em ogg/opus. null = não deu pra entender. */
export async function transcrever(bytes: ArrayBuffer, mime: string): Promise<string | null> {
  const tipo = mime.split(";")[0];
  const extensao = ({ "audio/ogg": "ogg", "audio/mpeg": "mp3", "audio/mp4": "m4a", "audio/webm": "webm", "audio/wav": "wav" } as Record<string, string>)[tipo] ?? "ogg";
  const form = new FormData();
  form.append("file", new Blob([bytes], { type: tipo }), `audio.${extensao}`);
  form.append("model", modeloAudio());
  form.append("languages[]", "pt");
  const r = await fetch(`${base()}/audio/transcriptions`, {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.OPENAI_API_KEY}` },
    body: form,
    signal: AbortSignal.timeout(30_000),
  });
  if (!r.ok) throw new Error(`Transcrição ${r.status}`);
  return ((await r.json()) as { text?: string }).text?.trim().slice(0, 1500) || null;
}
