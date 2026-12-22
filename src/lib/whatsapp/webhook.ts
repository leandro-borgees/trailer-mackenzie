// Lê o corpo (já autenticado) do webhook da Meta e grava. Devolve as conversas que precisam de resposta.
import { createServiceRoleClient } from "@/lib/supabase/service-role";
import { lojaLiberada } from "./config";
import { receberMensagem, type Entrada } from "./entrada";
import { mascararCartao } from "./seguranca";

interface MensagemMeta {
  id?: string;
  from?: string;
  to?: string;
  type?: string;
  timestamp?: string;
  text?: { body?: string };
  audio?: { id?: string; mime_type?: string };
  image?: { id?: string; mime_type?: string; caption?: string };
  interactive?: { button_reply?: { title?: string }; list_reply?: { title?: string } };
  button?: { text?: string };
}
export interface CorpoWebhook {
  entry?: {
    changes?: {
      field?: string;
      value?: {
        metadata?: { phone_number_id?: string };
        contacts?: { profile?: { name?: string }; wa_id?: string }[];
        messages?: MensagemMeta[];
        message_echoes?: MensagemMeta[];
      };
    }[];
  }[];
}

// reentrega da Meta muito depois: fica no histórico, mas não é respondida
const ATRASO_MAX_S = 10 * 60;

export function traduzir(m: MensagemMeta): Pick<Entrada, "tipo" | "texto" | "midiaId" | "midiaMime"> {
  if (m.type === "audio") return { tipo: "audio", texto: null, midiaId: m.audio?.id ?? null, midiaMime: m.audio?.mime_type ?? null };
  if (m.type === "image") return { tipo: "image", texto: m.image?.caption ?? null, midiaId: m.image?.id ?? null, midiaMime: m.image?.mime_type ?? null };
  const texto = m.text?.body ?? m.interactive?.button_reply?.title ?? m.interactive?.list_reply?.title ?? m.button?.text ?? null;
  return { tipo: texto === null ? "outro" : "text", texto, midiaId: null, midiaMime: null };
}

/** Lança se não conseguir gravar: a rota responde 500 e a Meta reenvia. */
export async function gravarWebhook(corpo: CorpoWebhook): Promise<{ conversas: string[]; lidas: { phoneNumberId: string; lojaId: string; wamid: string }[] }> {
  const db = createServiceRoleClient();
  const conversas = new Set<string>();
  const lidas: { phoneNumberId: string; lojaId: string; wamid: string }[] = [];
  for (const change of (corpo.entry ?? []).flatMap((e) => e.changes ?? [])) {
    const eco = change.field === "smb_message_echoes";
    const valor = change.value;
    const phoneNumberId = valor?.metadata?.phone_number_id;
    if ((!eco && change.field !== "messages") || !valor || !phoneNumberId) continue;

    const { data: numero, error } = await db.from("whatsapp_numeros").select("loja_id, lojas!inner(slug)").eq("phone_number_id", phoneNumberId).maybeSingle();
    if (error) throw new Error(error.message);
    // número de outro sistema do mesmo app, ou loja não liberada
    if (!numero || !lojaLiberada((numero.lojas as unknown as { slug: string }).slug)) continue;

    for (const m of (eco ? valor.message_echoes : valor.messages) ?? []) {
      const telefone = ((eco ? m.to : m.from) ?? "").replace(/\D/g, "");
      if (!m.id || !/^\d{8,15}$/.test(telefone)) continue;
      const t = traduzir(m);
      if (eco) {
        const r = await db.rpc("whatsapp_registrar_eco", { p_loja_id: numero.loja_id, p_telefone: telefone, p_wamid: m.id, p_tipo: t.tipo, p_texto: t.texto && mascararCartao(t.texto) });
        if (r.error) throw new Error(r.error.message);
        continue;
      }
      const nome = valor.contacts?.find((c) => c.wa_id === m.from)?.profile?.name ?? null;
      const { conversaId, nova } = await receberMensagem(db, { lojaId: numero.loja_id, telefone, nome, wamid: m.id, ...t });
      if (Number(m.timestamp) && Date.now() / 1000 - Number(m.timestamp) > ATRASO_MAX_S) {
        const r = await db.from("whatsapp_mensagens").update({ processada_em: new Date().toISOString() }).eq("wamid", m.id);
        if (r.error) throw new Error(r.error.message);
        continue;
      }
      // mesmo repetida: se o processo anterior caiu depois de gravar, a conversa ainda é respondida
      conversas.add(conversaId);
      if (nova) lidas.push({ phoneNumberId, lojaId: numero.loja_id, wamid: m.id });
    }
  }
  return { conversas: [...conversas], lidas };
}
