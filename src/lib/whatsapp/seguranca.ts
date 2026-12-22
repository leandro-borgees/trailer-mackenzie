// Dado de cartão nunca fica no histórico nem vai pro modelo.

function luhn(d: string): boolean {
  let soma = 0;
  for (let i = 0; i < d.length; i++) {
    let n = Number(d[d.length - 1 - i]);
    if (i % 2 === 1) n = n * 2 > 9 ? n * 2 - 9 : n * 2;
    soma += n;
  }
  return soma % 10 === 0;
}

export function mascararCartao(texto: string): string {
  return texto.replace(/\d(?:[ .-]?\d){12,18}/g, (trecho) => (luhn(trecho.replace(/\D/g, "")) ? "[número de cartão removido]" : trecho));
}

/** O WhatsApp usa um asterisco só para negrito. */
export function paraWhatsapp(texto: string): string {
  return texto.replace(/\*\*([\s\S]+?)\*\*/g, "*$1*").replace(/^#{1,6}\s+/gm, "").replace(/\n{3,}/g, "\n\n").trim();
}
