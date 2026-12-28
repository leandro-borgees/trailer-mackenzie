/** Data de lista como se fala: "agora há pouco", "hoje às 19h12", "ontem às 9h05", "12/12".
 * Documento, financeiro, validade e planilha continuam com a data completa. */
export function quando(iso: string, agora = Date.now(), fuso = "America/Sao_Paulo"): string {
  const d = new Date(iso);
  const dia = (x: number | Date) => new Date(x).toLocaleDateString("en-CA", { timeZone: fuso });
  const passou = agora - d.getTime();
  if (passou >= 0 && passou < 10 * 60_000) return "agora há pouco";
  const hora = d.toLocaleTimeString("pt-BR", { timeZone: fuso, hour: "numeric", minute: "2-digit" }).replace(":", "h");
  if (dia(d) === dia(agora)) return `hoje às ${hora}`;
  if (dia(d) === dia(agora - 86_400_000)) return `ontem às ${hora}`;
  const mesmoAno = dia(d).slice(0, 4) === dia(agora).slice(0, 4);
  return d.toLocaleDateString("pt-BR", { timeZone: fuso, day: "2-digit", month: "2-digit", ...(mesmoAno ? {} : { year: "numeric" }) });
}
