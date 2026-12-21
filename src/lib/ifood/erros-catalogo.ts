// Erros do iFood no Catalog em mensagens claras (pt-BR) para o lojista. Puro.
// Critério de homologação: tratar CONFLICT, NOT_FOUND e VALIDATION_ERROR com mensagem clara; 5xx/timeout se repete (repetir.ts), 4xx nunca.
import { ErroIfood } from "./config";

export interface ErroTraduzido {
  /** status HTTP que a nossa rota devolve */
  status: number;
  mensagem: string;
}

/** Lê `details[]` do corpo do erro (campo + motivo). Corpo ilegível = nada. */
function motivosDoCorpo(bruto?: string): string[] {
  if (!bruto) return [];
  try {
    const corpo = JSON.parse(bruto) as { error?: { details?: { field?: unknown; message?: unknown }[] }; details?: { field?: unknown; message?: unknown }[] };
    const lista = corpo.error?.details ?? corpo.details ?? [];
    return lista
      .map((d) => [typeof d.field === "string" ? d.field : null, typeof d.message === "string" ? d.message : null].filter(Boolean).join(": "))
      .filter(Boolean)
      .slice(0, 3);
  } catch {
    return [];
  }
}

/** `null` = não é erro vindo do iFood (a rota trata como erro nosso). `o que` = "o produto", "o preço"... */
export function traduzirErroIfood(e: unknown, oQue: string): ErroTraduzido | null {
  if (!(e instanceof ErroIfood) || e.statusOrigem === undefined) return null;
  const origem = e.statusOrigem;
  const codigo = e.detalhe?.code?.toUpperCase();
  if (origem === 409 || codigo === "CONFLICT") {
    return { status: 409, mensagem: `Conflito no iFood: já existe um item com o mesmo código ou nome. Confira o cardápio em "Ver no iFood" e reenvie ${oQue}.` };
  }
  if (origem === 404 || codigo === "NOT_FOUND") {
    return { status: 422, mensagem: `O iFood não encontrou ${oQue} (pode ter sido apagado lá). Reenvie o produto ao iFood.` };
  }
  if (origem === 401 || origem === 403) {
    return { status: 422, mensagem: "O iFood não autorizou a operação. Reconecte a conta em Integrações ou confira as permissões do aplicativo." };
  }
  if (origem === 429) return { status: 429, mensagem: "O iFood recebeu chamadas demais. Aguarde um minuto e tente de novo." };
  if (origem >= 400 && origem < 500) {
    const motivos = motivosDoCorpo(e.detalhe?.bruto);
    const detalhe = motivos.length ? motivos.join("; ") : e.detalhe?.message ?? "dados inválidos";
    return { status: 422, mensagem: `O iFood recusou ${oQue}: ${detalhe}.`.slice(0, 380) };
  }
  return { status: 502, mensagem: "O iFood não respondeu agora. Tente de novo em instantes." };
}
