/** Número digitado à brasileira. Com vírgula, ponto é milhar; sem vírgula, ponto com 1 ou 2 casas é decimal. */
export function numeroDigitado(texto: string): number {
  let s = texto.trim();
  if (s.includes(",")) s = s.replace(/\./g, "").replace(",", ".");
  else if (!/^\d+\.\d{1,2}$/.test(s)) s = s.replace(/\./g, "");
  const n = Number(s);
  return Number.isFinite(n) && n >= 0 ? n : 0;
}
