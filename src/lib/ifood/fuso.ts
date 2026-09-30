// O iFood interpreta a data/hora de uma pausa no fuso da LOJA e descarta o fuso
// enviado (verificado na loja de teste, que fica no Acre): por isso mandamos a
// hora local da loja, sem "Z". O fuso vem do estado do endereço da loja.

const FUSOS_POR_UF: Record<string, string> = {
  AC: "America/Rio_Branco",
  AM: "America/Manaus",
  RO: "America/Porto_Velho",
  RR: "America/Boa_Vista",
  MT: "America/Cuiaba",
  MS: "America/Campo_Grande",
};

/** Fuso da loja pela UF (Brasília pra todo o resto do país). */
export function fusoDoEstado(uf: string | null | undefined): string {
  return FUSOS_POR_UF[(uf ?? "").toUpperCase()] ?? "America/Sao_Paulo";
}

/** "2026-09-30T14:12:36": hora local no fuso dado, sem indicador de fuso. */
export function horaLocalSemFuso(data: Date, timeZone: string): string {
  const partes = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(data);
  const valor = (tipo: string) => partes.find((p) => p.type === tipo)!.value;
  return `${valor("year")}-${valor("month")}-${valor("day")}T${valor("hour")}:${valor("minute")}:${valor("second")}`;
}
