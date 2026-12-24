/** Link do WhatsApp da loja. null quando o telefone cadastrado não é um celular (DDD + 9 + 8 dígitos). */
export function linkWhatsapp(telefone: string | null | undefined, mensagem: string): string | null {
  let d = (telefone ?? "").replace(/\D/g, "");
  if (d.length === 13 && d.startsWith("55")) d = d.slice(2);
  if (d.length !== 11 || d[2] !== "9") return null;
  return `https://wa.me/55${d}?text=${encodeURIComponent(mensagem)}`;
}
