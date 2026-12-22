// Liga o motor à Meta, ao banco e à cobrança de verdade. Só servidor.
import { createServiceRoleClient } from "@/lib/supabase/service-role";
import { criarBancoSupabase } from "./banco-supabase";
import { cobrarPedidoWhatsapp } from "./cobranca";
import { urlBase } from "./config";
import { linkCartao, textoCobranca } from "./mensagens-cobranca";
import { baixarMidia, enviarTexto, type Numero } from "./meta";
import { modeloOpenAI, transcrever } from "./llm";
import { processarConversa, type Deps, type Resultado } from "./motor";

export async function numeroDaLoja(lojaId: string): Promise<Numero | null> {
  const db = createServiceRoleClient();
  const [n, s] = await Promise.all([
    db.from("whatsapp_numeros").select("phone_number_id").eq("loja_id", lojaId).maybeSingle(),
    db.from("whatsapp_numeros_secretos").select("access_token").eq("loja_id", lojaId).maybeSingle(),
  ]);
  if (n.error || s.error) throw new Error((n.error ?? s.error)!.message);
  return n.data && s.data ? { phoneNumberId: n.data.phone_number_id, accessToken: s.data.access_token } : null;
}

/** Cartão vai por link; Pix vai no chat (com o link como alternativa). */
async function cobrarNoChat(pedidoId: string, metodo?: "pix" | "cartao"): Promise<string[]> {
  if (!urlBase()) throw new Error("WHATSAPP_URL_BASE não configurada.");
  const db = createServiceRoleClient();
  const { data, error } = await db.from("pedidos").select("pagamento_metodo, status, estoque_pendente_em").eq("id", pedidoId).single();
  if (error) throw new Error(error.message);
  const link = linkCartao(urlBase(), pedidoId);
  if ((metodo ?? (data.pagamento_metodo === "pix" ? "pix" : "cartao")) === "pix") {
    return textoCobranca(await cobrarPedidoWhatsapp(pedidoId, "pix"), link);
  }
  // link não cobra nada: quem cobra (e cancela um Pix aberto) é a página
  if (data.status !== "aguardando_pagamento" || data.estoque_pendente_em) return textoCobranca({ estado: "paga" }, link);
  return [`Pra pagar no cartão é por este link seguro (vale 1 hora):\n${link}`];
}

/** Roda a conversa. A loja só responde com número conectado e o "Chatbot ligado" da tela. */
export async function atenderConversa(conversaId: string): Promise<Resultado> {
  const db = createServiceRoleClient();
  const banco = criarBancoSupabase();
  const conversa = await banco.conversa(conversaId);
  if (!conversa) return "ignorada";
  const [numero, config] = await Promise.all([
    numeroDaLoja(conversa.lojaId),
    db.from("loja_whatsapp").select("chatbot_ativo").eq("loja_id", conversa.lojaId).maybeSingle(),
  ]);
  if (!numero || !config.data?.chatbot_ativo) {
    // fica só registrada: ligar o robô depois não pode responder mensagem velha
    await banco.marcarProcessadas((await banco.pendentes(conversaId)).map((m) => m.id));
    return "ignorada";
  }
  const deps: Deps = {
    banco,
    modelo: modeloOpenAI,
    transcrever,
    baixarMidia: (id) => baixarMidia(numero.accessToken, id),
    enviar: async (telefone, texto) => void (await enviarTexto(numero, telefone, texto)),
    cobrar: cobrarNoChat,
  };
  return processarConversa(conversaId, deps);
}

/** "ocupada": outra chamada está respondendo; uma mensagem que entrou no fim do turno dela não pode ficar sem resposta. */
export async function atenderComRetentativa(conversaId: string): Promise<void> {
  try {
    for (let i = 0; i < 3; i++) {
      if ((await atenderConversa(conversaId)) !== "ocupada") return;
      await new Promise((ok) => setTimeout(ok, 5_000));
    }
  } catch (e) {
    console.error("[whatsapp] falha ao atender", conversaId, e instanceof Error ? e.message : e);
  }
}
