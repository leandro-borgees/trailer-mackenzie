import { after, NextResponse } from "next/server";
import { botPausado, whatsappAtivo } from "@/lib/whatsapp/config";
import { assinaturaValida, marcarLidaDigitando } from "@/lib/whatsapp/meta";
import { atenderComRetentativa, numeroDaLoja } from "@/lib/whatsapp/servidor";
import { gravarWebhook, type CorpoWebhook } from "@/lib/whatsapp/webhook";

export const maxDuration = 60;

/** Verificação da Meta ao configurar o override. Não depende do banco. */
export async function GET(request: Request) {
  if (!whatsappAtivo()) return new NextResponse(null, { status: 404 });
  const p = new URL(request.url).searchParams;
  if (p.get("hub.mode") === "subscribe" && p.get("hub.verify_token") === process.env.WHATSAPP_VERIFY_TOKEN) {
    return new NextResponse(p.get("hub.challenge") ?? "", { status: 200 });
  }
  return new NextResponse(null, { status: 403 });
}

export async function POST(request: Request) {
  if (!whatsappAtivo()) return new NextResponse(null, { status: 404 });
  const cru = await request.text();
  if (!assinaturaValida(cru, request.headers.get("x-hub-signature-256"))) return new NextResponse(null, { status: 401 });
  let corpo: CorpoWebhook;
  try {
    corpo = JSON.parse(cru);
  } catch {
    return NextResponse.json({ ok: true });
  }

  let gravado;
  try {
    gravado = await gravarWebhook(corpo);
  } catch (e) {
    console.error("[whatsapp] webhook não gravou", e instanceof Error ? e.message : e);
    return new NextResponse(null, { status: 500 });
  }

  const { conversas, lidas } = gravado;
  if (conversas.length && !botPausado()) {
    after(async () => {
      for (const l of lidas) {
        const numero = await numeroDaLoja(l.lojaId).catch(() => null);
        if (numero) await marcarLidaDigitando(numero, l.wamid);
      }
      await Promise.all(conversas.map(atenderComRetentativa));
    });
  }
  return NextResponse.json({ ok: true });
}
