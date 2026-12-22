import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { createServiceRoleClient } from "@/lib/supabase/service-role";
import { enviarAvisos } from "@/lib/whatsapp/avisos";
import { whatsappAtivo } from "@/lib/whatsapp/config";
import { atenderComRetentativa } from "@/lib/whatsapp/servidor";

export const maxDuration = 60;

function segredoConfere(recebido: string | null): boolean {
  const esperado = process.env.CRON_SECRET;
  if (!esperado || !recebido) return false;
  const a = Buffer.from(recebido);
  const b = Buffer.from(`Bearer ${esperado}`);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Garantia do que o `after()` não fez: avisos pendentes, mensagens sem resposta e retenção. */
export async function POST(request: Request) {
  if (!segredoConfere(request.headers.get("authorization"))) return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
  if (!whatsappAtivo()) return NextResponse.json({ ok: true, desligado: true });
  const db = createServiceRoleClient();
  const agora = Date.now();
  const avisos = await enviarAvisos();
  // entre 1 e 10 min paradas: antes disso o webhook ainda está cuidando
  const { data, error } = await db
    .from("whatsapp_mensagens")
    .select("conversa_id")
    .eq("direcao", "entrada")
    .is("processada_em", null)
    .lt("criado_em", new Date(agora - 60_000).toISOString())
    .gt("criado_em", new Date(agora - 600_000).toISOString())
    .limit(50);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  const conversas = [...new Set((data ?? []).map((m) => m.conversa_id as string))].slice(0, 5);
  await Promise.all(conversas.map(atenderComRetentativa));
  // uma vez por hora basta
  if (new Date(agora).getUTCMinutes() === 0) await db.rpc("whatsapp_limpar_expirados");
  return NextResponse.json({ ok: true, avisos, conversas: conversas.length });
}
