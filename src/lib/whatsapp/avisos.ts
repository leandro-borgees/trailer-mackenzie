// "Pagamento confirmado": a fila é preenchida por gatilho quando o pedido entra em preparo. Só servidor.
import { createServiceRoleClient } from "@/lib/supabase/service-role";
import { lojaLiberada, whatsappAtivo } from "./config";
import { ErroMeta, enviarTexto } from "./meta";
import { numeroDaLoja } from "./servidor";

export const TEXTO_PAGO = "Pagamento confirmado ✅ Teu pedido já tá em preparo!";
const JANELA_MS = 24 * 60 * 60 * 1000;

interface Aviso {
  id: string;
  loja_id: string;
  loja_slug: string;
  tentativas: number;
  conversa_id: string | null;
  telefone: string | null;
  ultima_entrada: string | null;
}

/** Envia o que está pendente. Só repete quando a Meta recusou com certeza. */
export async function enviarAvisos(limite = 20): Promise<number> {
  if (!whatsappAtivo()) return 0;
  const db = createServiceRoleClient();
  const { data, error } = await db.rpc("whatsapp_reivindicar_avisos", { p_limite: limite });
  if (error) throw new Error(error.message);
  let enviados = 0;
  for (const a of (data ?? []) as Aviso[]) {
    const marcar = async (status: string, erro: string | null = null) => {
      const r = await db.from("whatsapp_avisos").update({ status, erro: erro?.slice(0, 300) ?? null, atualizado_em: new Date().toISOString() }).eq("id", a.id);
      if (r.error) console.error("[whatsapp] não marquei o aviso", a.id, r.error.message);
    };
    try {
      const numero = lojaLiberada(a.loja_slug) ? await numeroDaLoja(a.loja_id) : null;
      if (!numero || !a.telefone) await marcar("falhou", "loja sem WhatsApp ou pedido sem conversa");
      else if (!a.ultima_entrada || Date.now() - Date.parse(a.ultima_entrada) > JANELA_MS) await marcar("falhou", "fora da janela de 24 h");
      else {
        await enviarTexto(numero, a.telefone, TEXTO_PAGO);
        await marcar("enviado");
        await db.from("whatsapp_mensagens").insert({ loja_id: a.loja_id, conversa_id: a.conversa_id, direcao: "saida", texto: TEXTO_PAGO });
        enviados++;
      }
    } catch (e) {
      const mensagem = e instanceof Error ? e.message : String(e);
      // falha antes de chegar na Meta (banco) também é seguro repetir
      const incerto = e instanceof ErroMeta && e.incerto;
      await marcar(incerto ? "incerto" : a.tentativas < 3 ? "pendente" : "falhou", mensagem);
    }
  }
  return enviados;
}

/** Depois do webhook de pagamento: nunca lança e nunca atrasa a resposta. */
export async function dispararAvisos(): Promise<void> {
  try {
    await enviarAvisos(5);
  } catch (e) {
    console.error("[whatsapp] avisos", e instanceof Error ? e.message : e);
  }
}
