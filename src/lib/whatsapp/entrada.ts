// Única porta de entrada de mensagem (o webhook da fase seguinte usa só isto): o cartão é mascarado ANTES de gravar.
import { mascararCartao } from "./seguranca";

export interface Entrada {
  lojaId: string;
  telefone: string;
  nome: string | null;
  wamid: string;
  tipo: "text" | "audio" | "image" | "outro";
  texto: string | null;
  midiaId: string | null;
  midiaMime: string | null;
}

type Rpc = { rpc: (fn: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { message: string } | null }> };

/** nova = false: reenvio da Meta, já gravado. */
export async function receberMensagem(db: Rpc, e: Entrada): Promise<{ conversaId: string; nova: boolean }> {
  const { data, error } = await db.rpc("whatsapp_receber_mensagem", {
    p_loja_id: e.lojaId,
    p_telefone: e.telefone,
    p_nome: e.nome && mascararCartao(e.nome),
    p_wamid: e.wamid,
    p_tipo: e.tipo,
    p_texto: e.texto && mascararCartao(e.texto),
    p_midia_id: e.midiaId,
    p_midia_mime: e.midiaMime,
  });
  if (error) throw new Error(error.message);
  const r = data as { conversa_id: string; nova: boolean };
  return { conversaId: r.conversa_id, nova: r.nova };
}
