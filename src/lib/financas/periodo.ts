// Datas no fuso da LOJA (não o de São Paulo fixo). Puro.

function deslocamentoMs(instante: Date, fuso: string): number {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", { timeZone: fuso, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" })
      .formatToParts(instante)
      .map((x) => [x.type, x.value]),
  );
  return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second) - Math.floor(instante.getTime() / 1000) * 1000;
}

/** Instante (UTC) em que começa o dia "aaaa-mm-dd" no fuso informado. */
export function inicioDoDiaNoFuso(data: string, fuso: string): Date {
  const [a, m, d] = data.split("-").map(Number);
  const chute = Date.UTC(a, m - 1, d);
  let t = chute - deslocamentoMs(new Date(chute), fuso);
  const corrigido = chute - deslocamentoMs(new Date(t), fuso); // vira o horário de verão no meio do caminho
  if (corrigido !== t) t = corrigido;
  return new Date(t);
}

/** Dia "aaaa-mm-dd" de um instante, no fuso informado. */
export function diaNoFuso(instante: Date | string, fuso: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: fuso }).format(new Date(instante));
}

export function somarDias(data: string, dias: number): string {
  const d = new Date(`${data}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

/** Intervalo [inicio, fim) em UTC que cobre os dias de `de` a `ate` (inclusive) no fuso da loja. */
export function intervaloDoPeriodo(de: string, ate: string, fuso: string): { inicio: Date; fim: Date } {
  return { inicio: inicioDoDiaNoFuso(de, fuso), fim: inicioDoDiaNoFuso(somarDias(ate, 1), fuso) };
}
