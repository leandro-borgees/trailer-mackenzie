import { NextResponse } from "next/server";
import { acessoAssistente, reservarUso } from "@/lib/assistente/acesso";
import { mapearColunasComIA, type ColunaEsperada } from "@/lib/importacao/mapear-colunas";

export const maxDuration = 45;

export async function POST(request: Request) {
  const nao = (status: number, error: string) => NextResponse.json({ error }, { status });
  const body = await request.json().catch(() => null);
  if (!body) return nao(400, "Corpo inválido.");
  const { slug, cabecalho, amostras, colunas } = body as { slug?: unknown; cabecalho?: unknown; amostras?: unknown; colunas?: unknown };
  if (!Array.isArray(cabecalho) || !cabecalho.every((c) => typeof c === "string")) return nao(400, "Cabeçalho inválido.");
  if (!Array.isArray(amostras) || !amostras.every((l) => Array.isArray(l))) return nao(400, "Amostras inválidas.");
  if (!Array.isArray(colunas) || colunas.length === 0) return nao(400, "Colunas esperadas não informadas.");

  const acesso = await acessoAssistente(slug);
  if ("erro" in acesso) return acesso.erro;

  if ((await reservarUso(acesso.ctx.lojaId, acesso.ctx.userId, "mensagem")) === null) {
    return nao(429, "O limite de uso da IA de hoje acabou. Amanhã volta, ou preencha o cabeçalho manualmente.");
  }

  try {
    const resultado = await mapearColunasComIA(
      cabecalho as string[],
      (amostras as string[][]).map((l) => l.map((c) => String(c ?? "").slice(0, 200))),
      colunas as ColunaEsperada[],
    );
    return NextResponse.json(resultado);
  } catch (e) {
    console.error("[importacao] mapear-colunas falhou", e);
    return nao(502, "Não consegui identificar as colunas agora. Renomeie o cabeçalho conforme o modelo e tente de novo.");
  }
}
