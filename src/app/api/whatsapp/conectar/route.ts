import { NextResponse } from "next/server";
import { lojaDoAdmin } from "@/lib/whatsapp/acesso";
import { conectarNumero, desconectarNumero, ErroConexao } from "@/lib/whatsapp/conexao";

export const maxDuration = 60;

const negado = () => NextResponse.json({ error: "Sem permissão." }, { status: 403 });
const texto = (v: unknown, padrao: RegExp) => (typeof v === "string" && padrao.test(v) ? v : null);

export async function POST(request: Request) {
  const b = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const loja = await lojaDoAdmin(b?.lojaId);
  if (!loja) return negado();
  const code = texto(b?.code, /^[\w\-.#]{10,2000}$/);
  const wabaId = texto(b?.wabaId, /^\d{5,30}$/);
  if (!code || !wabaId) return NextResponse.json({ error: "Dados incompletos." }, { status: 400 });
  try {
    const numero = await conectarNumero(loja.id, { code, wabaId, phoneNumberId: texto(b?.phoneNumberId, /^\d{5,30}$/) ?? undefined, coexistencia: b?.coexistencia === true });
    return NextResponse.json({ ok: true, numero });
  } catch (e) {
    console.error("[whatsapp] conectar", e instanceof Error ? e.message : e);
    return NextResponse.json({ error: e instanceof ErroConexao ? e.message : "Não deu pra concluir a conexão agora." }, { status: e instanceof ErroConexao ? 409 : 500 });
  }
}

export async function DELETE(request: Request) {
  const loja = await lojaDoAdmin(new URL(request.url).searchParams.get("lojaId"));
  if (!loja) return negado();
  try {
    await desconectarNumero(loja.id);
    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("[whatsapp] desconectar", e instanceof Error ? e.message : e);
    return NextResponse.json({ error: e instanceof ErroConexao ? e.message : "Não deu pra desconectar agora." }, { status: 500 });
  }
}
