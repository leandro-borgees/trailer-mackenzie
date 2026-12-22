// Ajustes do atendimento por WhatsApp. Só servidor.

/** Lojas (slug) liberadas: env WHATSAPP_LOJAS, separada por vírgula. Padrão só a loja de teste. */
export function lojaLiberada(slug: string, env: string | undefined = process.env.WHATSAPP_LOJAS): boolean {
  return (env || "loja-teste").split(",").map((s) => s.trim()).includes(slug);
}

export const LIMITE_CONVERSA_15MIN = 30;
export const limiteTokensMes = () => Number(process.env.WHATSAPP_LIMITE_TOKENS_MES) || 1_000_000;
export const modeloBot = () => process.env.WHATSAPP_BOT_MODELO || process.env.ASSISTENTE_MODELO || "gpt-6.2-sol";
export const modeloAudio = () => process.env.ASSISTENTE_MODELO_AUDIO || "gpt-transcribe";
export const botPausado = () => process.env.WHATSAPP_BOT_PAUSADO === "1";

/** Silêncio do cliente antes de responder: junta mensagens mandadas em sequência. */
export const DEBOUNCE_MS = 4_000;

/** Tempo máximo de um turno (função de 60 s). A trava dura bem mais que orçamento + última chamada de 30 s. */
export const ORCAMENTO_TURNO_MS = 42_000;
export const TRAVA_SEGUNDOS = 180;

/** Sem os segredos do app da Meta nada do WhatsApp liga (webhook, conexão, fila e painel). */
export const whatsappAtivo = () => Boolean(process.env.WHATSAPP_APP_SECRET && process.env.WHATSAPP_VERIFY_TOKEN);
/** Endereço público do sistema (link do cartão e webhook). "" = não configurado. */
export const urlBase = () => (process.env.WHATSAPP_URL_BASE || "").replace(/\/+$/, "");
export const URL_WEBHOOK = () => `${urlBase()}/api/webhooks/whatsapp`;
