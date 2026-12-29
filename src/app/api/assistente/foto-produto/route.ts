import { NextResponse } from "next/server";
import { acessoAssistente, reservarUso } from "@/lib/assistente/acesso";

export const maxDuration = 60;

const INSTRUCOES = `Você vê a foto de um prato ou produto de um estabelecimento de comida, pra ajudar a preencher o cadastro dele.
Responda SÓ com um JSON válido, sem markdown, com as chaves: nome (até 60 caracteres, nome curto e apetitoso do prato, em português), categoria
(uma palavra ou poucas, ex.: "Lanches", "Bebidas", "Sobremesas", "Pratos"), descricao (até 160 caracteres, os ingredientes/o que parece ter, em
português, sem repetir o nome) e preco_sugerido (número em reais, sua melhor estimativa pro Brasil; se não der pra estimar, use null).
Se a foto não parecer comida, devolva nome vazio.`;

interface Sugestao {
  nome?: string;
  categoria?: string;
  descricao?: string;
  preco_sugerido?: number | null;
}

export async function POST(request: Request) {
  const nao = (status: number, error: string) => NextResponse.json({ error }, { status });
  const form = await request.formData().catch(() => null);
  if (!form) return nao(400, "Foto não recebida.");
  const acesso = await acessoAssistente(form.get("slug"));
  if ("erro" in acesso) return acesso.erro;

  const chave = process.env.OPENAI_API_KEY;
  if (!chave) return nao(501, "O assistente não está ligado nesta loja.");
  const foto = form.get("foto");
  if (!(foto instanceof File) || foto.size === 0) return nao(400, "Foto não recebida.");
  if (foto.size > 8 * 1024 * 1024) return nao(413, "Foto muito grande. Tente uma menor.");
  if (!foto.type.startsWith("image/")) return nao(400, "Isso não é uma imagem.");

  if ((await reservarUso(acesso.ctx.lojaId, acesso.ctx.userId, "foto")) === null) {
    return nao(429, "O limite de fotos de hoje acabou. Amanhã volta.");
  }

  try {
    const base64 = Buffer.from(await foto.arrayBuffer()).toString("base64");
    const r = await fetch(`${process.env.OPENAI_BASE_URL || "https://api.openai.com/v1"}/responses`, {
      method: "POST",
      headers: { Authorization: `Bearer ${chave}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: process.env.ASSISTENTE_MODELO || "gpt-6.2-sol",
        store: false,
        reasoning: { effort: "low" },
        max_output_tokens: 500,
        instructions: INSTRUCOES,
        input: [
          {
            role: "user",
            content: [
              { type: "input_text", text: "Preencha o cadastro a partir desta foto." },
              { type: "input_image", image_url: `data:${foto.type};base64,${base64}` },
            ],
          },
        ],
      }),
      signal: AbortSignal.timeout(45_000),
    });
    if (!r.ok) {
      console.error("[assistente] foto-produto falhou", r.status, (await r.text()).slice(0, 300));
      return nao(502, "Não consegui olhar a foto agora. Tente de novo.");
    }
    const resposta = (await r.json()) as { output?: { type?: string; content?: { type: string; text?: string }[] }[] };
    const texto = (resposta.output ?? [])
      .filter((i) => i.type === "message")
      .flatMap((i) => i.content ?? [])
      .flatMap((c) => (c.type === "output_text" && c.text ? [c.text] : []))
      .join("")
      .trim();
    let sugestao: Sugestao;
    try {
      sugestao = JSON.parse(texto.replace(/^```(?:json)?|```$/g, "").trim()) as Sugestao;
    } catch {
      console.error("[assistente] foto-produto: resposta não é JSON", texto.slice(0, 300));
      return nao(502, "Não consegui entender o que vi na foto. Preencha à mão.");
    }
    if (!sugestao.nome?.trim()) return nao(422, "Não reconheci um prato nessa foto. Preencha à mão.");
    return NextResponse.json({
      nome: sugestao.nome.trim().slice(0, 60),
      categoria: sugestao.categoria?.trim().slice(0, 40) || null,
      descricao: sugestao.descricao?.trim().slice(0, 160) || null,
      preco_sugerido: typeof sugestao.preco_sugerido === "number" && sugestao.preco_sugerido > 0 ? Math.round(sugestao.preco_sugerido * 100) / 100 : null,
    });
  } catch (e) {
    console.error("[assistente] foto-produto falhou", e);
    return nao(502, "Não consegui olhar a foto agora. Tente de novo.");
  }
}
