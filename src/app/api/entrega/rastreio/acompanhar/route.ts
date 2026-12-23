import { NextResponse } from "next/server";
import { lerTokenCliente } from "@/lib/entrega/rastreio-token";
import { acompanhamento, demoAcompanhamento } from "@/lib/entrega/links";
import { modoDemo } from "@/lib/mock/demo/modo";

const semCache = { "Cache-Control": "private, no-store" };

/** Leitura do link do cliente. Sem login: a autorização é o token assinado, só de leitura. */
export async function GET(request: Request) {
  const token = new URL(request.url).searchParams.get("token");
  if (modoDemo) {
    const d = token === "demo" ? demoAcompanhamento() : null;
    return d ? NextResponse.json(d, { headers: semCache }) : NextResponse.json({ error: "Link inválido ou vencido." }, { status: 410 });
  }
  const pedidoId = lerTokenCliente(token);
  if (!pedidoId) return NextResponse.json({ error: "Link inválido ou vencido." }, { status: 410 });
  const d = await acompanhamento(pedidoId);
  return d ? NextResponse.json(d, { headers: semCache }) : NextResponse.json({ error: "Pedido não encontrado." }, { status: 404 });
}
