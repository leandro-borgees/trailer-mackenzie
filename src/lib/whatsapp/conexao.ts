// Conectar o número da loja (Embedded Signup v4) com override de webhook POR NÚMERO. Só servidor.
import { createHmac } from "node:crypto";
import { createServiceRoleClient } from "@/lib/supabase/service-role";
import { URL_WEBHOOK, urlBase } from "./config";
import {
  definirWebhookDoNumero,
  ErroMeta,
  garantirAssinaturaDaWaba,
  listarNumeros,
  registrarNumero,
  trocarCodigoPorToken,
  webhookDoNumero,
} from "./meta";
import { numeroDaLoja } from "./servidor";

/** Sempre o mesmo pro mesmo número: registrar de novo exige o PIN anterior. */
function pinDoNumero(phoneNumberId: string): string {
  const h = createHmac("sha256", `whatsapp-pin:v1:${process.env.WHATSAPP_APP_SECRET}`).update(phoneNumberId).digest();
  return String(h.readUInt32BE(0) % 1_000_000).padStart(6, "0");
}

/** Erro com texto pra mostrar ao lojista. */
export class ErroConexao extends Error {}

export interface PedidoConexao {
  code: string;
  wabaId: string;
  phoneNumberId?: string;
  /** número que continua no app WhatsApp Business: não pode ser registrado de novo */
  coexistencia: boolean;
}

export async function conectarNumero(lojaId: string, p: PedidoConexao): Promise<string | null> {
  if (!urlBase().startsWith("https://")) throw new ErroConexao("Endereço do sistema não configurado (WHATSAPP_URL_BASE).");
  const db = createServiceRoleClient();
  if (await numeroDaLoja(lojaId)) throw new ErroConexao("Já existe um número conectado. Desconecte antes.");

  const accessToken = await trocarCodigoPorToken(p.code);
  // ids vêm do navegador: só vale o par que o token desta troca enxerga
  const numeros = await listarNumeros(accessToken, p.wabaId);
  const escolhido = p.phoneNumberId ? numeros.find((n) => n.id === p.phoneNumberId) : numeros.length === 1 ? numeros[0] : undefined;
  if (!escolhido) throw new ErroConexao("Não consegui identificar o número nessa conta da Meta.");
  const numero = { phoneNumberId: escolhido.id, accessToken };

  const atual = await webhookDoNumero(numero);
  if (atual && atual !== URL_WEBHOOK()) throw new ErroConexao("Esse número já é atendido por outro sistema. Desconecte lá primeiro.");
  await garantirAssinaturaDaWaba(accessToken, p.wabaId);

  const exibicao = escolhido.display_phone_number ?? null;
  const gravado = await db
    .from("whatsapp_numeros")
    .insert({ loja_id: lojaId, waba_id: p.wabaId, phone_number_id: escolhido.id, numero_exibicao: exibicao, coexistencia: p.coexistencia });
  if (gravado.error) throw new ErroConexao(gravado.error.code === "23505" ? "Esse número já está em outra loja." : "Não consegui gravar o número.");
  try {
    const pin = p.coexistencia ? null : pinDoNumero(numero.phoneNumberId);
    const segredo = await db.from("whatsapp_numeros_secretos").insert({ loja_id: lojaId, access_token: accessToken, pin });
    if (segredo.error) throw new Error(segredo.error.message);
    if (pin) await registrarNumero(numero, pin);
    // por último: a partir daqui as mensagens chegam neste sistema
    await definirWebhookDoNumero(numero, URL_WEBHOOK());
  } catch (e) {
    // sem override as mensagens iriam para o outro sistema: não fica "conectado" pela metade.
    // num timeout o override pode ter sido gravado: tenta limpar antes de perder o token
    await definirWebhookDoNumero(numero, "").catch(() => {});
    await db.from("whatsapp_numeros").delete().eq("loja_id", lojaId);
    throw e;
  }
  return exibicao;
}

/** Remove só o override DESTE número; a assinatura do app na WABA fica (é compartilhada). */
export async function desconectarNumero(lojaId: string): Promise<void> {
  const numero = await numeroDaLoja(lojaId);
  if (numero) {
    try {
      await definirWebhookDoNumero(numero, "");
    } catch (e) {
      // sem resposta: sem o token ninguém mais tiraria o override, então não apaga
      if (e instanceof ErroMeta && e.incerto) throw new ErroConexao("A Meta não respondeu. Tente desconectar de novo.");
      // token já revogado na Meta não impede de desconectar aqui
      console.error("[whatsapp] override não removido", e instanceof Error ? e.message : e);
    }
  }
  const r = await createServiceRoleClient().from("whatsapp_numeros").delete().eq("loja_id", lojaId);
  if (r.error) throw new Error(r.error.message);
}
