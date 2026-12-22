// Chamado pelos webhooks do Mercado Pago. Inerte sem as envs do WhatsApp; o cron é a garantia.
import { after } from "next/server";
import { whatsappAtivo } from "./config";

export function avisarDepoisDoPagamento(): void {
  if (!whatsappAtivo()) return;
  try {
    after(async () => (await import("./avisos")).dispararAvisos());
  } catch (e) {
    console.error("[whatsapp] não agendei o aviso", e instanceof Error ? e.message : e);
  }
}
