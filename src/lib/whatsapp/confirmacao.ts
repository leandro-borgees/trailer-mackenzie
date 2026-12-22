// Portado do robô do Pulso: o servidor (não o modelo) decide se a mensagem é um "sim".

const MAX_PALAVRAS = 6;

const AFIRMATIVAS = new Set(
  ("sim s ss simm isso confirmo confirmar confirmado confirma ok okay pode podem fechado fechou fecha combinado certo " +
    "beleza blz perfeito claro uhum aham positivo bora manda").split(" "),
);

// Lista FECHADA: qualquer palavra fora daqui ("cartão", "errado", "pensar", "coca") manda a mensagem pro modelo.
const NEUTRAS = new Set(
  ("fechar mandar fazer marcar enviar o a pedido ai entao ta esta tudo e por favor pf pfv com certeza obrigado obrigada " +
    "valeu vlw ser isso mesmo entregar").split(" "),
);

export function ehConfirmacao(texto: string | null | undefined): boolean {
  if (!texto || texto.includes("?")) return false;
  const palavras = texto
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    // pontuação e emoji viram espaço; letra e número ficam
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .split(/\s+/)
    .filter(Boolean);
  if (palavras.length === 0 || palavras.length > MAX_PALAVRAS) return false;
  return palavras.some((p) => AFIRMATIVAS.has(p)) && palavras.every((p) => AFIRMATIVAS.has(p) || NEUTRAS.has(p));
}
