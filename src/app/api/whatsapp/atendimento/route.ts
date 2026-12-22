import { NextResponse } from "next/server";
import { createServiceRoleClient } from "@/lib/supabase/service-role";
import { lojaDoAdmin } from "@/lib/whatsapp/acesso";
import { enviarTexto, ErroMeta } from "@/lib/whatsapp/meta";
import { numeroDaLoja } from "@/lib/whatsapp/servidor";

const erro = (mensagem: string, status: number) => NextResponse.json({ error: mensagem }, { status });

/** Lista de conversas, ou as mensagens de uma. service_role: TUDO filtrado pela loja já conferida. */
export async function GET(request: Request) {
  const q = new URL(request.url).searchParams;
  const loja = await lojaDoAdmin(q.get("lojaId"));
  if (!loja) return erro("Sem permissão.", 403);
  const db = createServiceRoleClient();
  const conversaId = q.get("conversaId");
  if (conversaId) {
    const r = await db.from("whatsapp_mensagens").select("id, direcao, tipo, texto, criado_em").eq("loja_id", loja.id).eq("conversa_id", conversaId).order("seq", { ascending: false }).limit(50);
    return r.error ? erro("Atendimento indisponível.", 500) : NextResponse.json({ mensagens: r.data.reverse() });
  }
  const r = await db.from("whatsapp_conversas").select("id, telefone, nome_contato, estado, motivo_humano").eq("loja_id", loja.id).order("estado", { ascending: false }).order("criado_em", { ascending: false }).limit(100);
  return r.error ? erro("Atendimento indisponível.", 500) : NextResponse.json({ conversas: r.data });
}

export async function POST(request: Request) {
  const b = (await request.json().catch(() => null)) as { lojaId?: string; conversaId?: string; acao?: string; texto?: string } | null;
  const loja = await lojaDoAdmin(b?.lojaId);
  if (!loja || !b?.conversaId) return erro("Sem permissão.", 403);
  const db = createServiceRoleClient();

  if (b.acao === "assumir" || b.acao === "devolver") {
    const r = await db.rpc("whatsapp_definir_atendimento", { p_loja_id: loja.id, p_conversa_id: b.conversaId, p_humano: b.acao === "assumir" });
    return r.error || !r.data ? erro("Não deu pra mudar o atendimento.", 400) : NextResponse.json({ ok: true });
  }

  const texto = b.texto?.trim().slice(0, 4000);
  if (b.acao !== "responder" || !texto) return erro("Pedido inválido.", 400);
  const c = await db.from("whatsapp_conversas").select("telefone, estado").eq("loja_id", loja.id).eq("id", b.conversaId).maybeSingle();
  if (!c.data) return erro("Conversa não encontrada.", 404);
  if (c.data.estado !== "humano") return erro("Assuma a conversa antes de responder.", 409);
  const ultima = await db.from("whatsapp_mensagens").select("criado_em").eq("conversa_id", b.conversaId).eq("direcao", "entrada").order("seq", { ascending: false }).limit(1).maybeSingle();
  if (!ultima.data || Date.now() - Date.parse(ultima.data.criado_em) > 24 * 60 * 60 * 1000) {
    return erro("Passou de 24 h da última mensagem do cliente: o WhatsApp não deixa mais responder por aqui.", 409);
  }
  const numero = await numeroDaLoja(loja.id);
  if (!numero) return erro("Nenhum número conectado.", 409);
  try {
    await enviarTexto(numero, c.data.telefone, texto);
  } catch (e) {
    console.error("[whatsapp] resposta da loja", e instanceof Error ? e.message : e);
    return erro(e instanceof ErroMeta && e.incerto ? "Não sei se a mensagem saiu. Confira antes de reenviar." : "A Meta recusou a mensagem.", 502);
  }
  await db.from("whatsapp_mensagens").insert({ loja_id: loja.id, conversa_id: b.conversaId, direcao: "saida", texto });
  return NextResponse.json({ ok: true });
}
