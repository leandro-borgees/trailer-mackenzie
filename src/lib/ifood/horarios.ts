// Horários de funcionamento no formato do iFood (puro). O PUT do iFood substitui a SEMANA INTEIRA:
// dia sem turno fica fechado. Por isso a tela sempre carrega o que está lá e manda a lista completa.

export const DIAS_IFOOD = ["MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY", "SUNDAY"] as const;
export type DiaIfood = (typeof DIAS_IFOOD)[number];

export const NOME_DIA: Record<DiaIfood, string> = {
  MONDAY: "Segunda",
  TUESDAY: "Terça",
  WEDNESDAY: "Quarta",
  THURSDAY: "Quinta",
  FRIDAY: "Sexta",
  SATURDAY: "Sábado",
  SUNDAY: "Domingo",
};

/** Turno como a tela edita: "HH:MM" de abertura e fechamento. */
export interface Turno {
  dia: DiaIfood;
  abre: string;
  fecha: string;
}

export interface TurnoIfood {
  dayOfWeek: DiaIfood;
  start: string;
  duration: number;
}

const HORA = /^([01]\d|2[0-3]):[0-5]\d$/;
const minutos = (h: string) => Number(h.slice(0, 2)) * 60 + Number(h.slice(3, 5));
const hora = (m: number) => `${String(Math.floor(m / 60) % 24).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

/** Fechamento menor ou igual à abertura = vai até o dia seguinte. */
function duracao(t: Turno) {
  const d = minutos(t.fecha) - minutos(t.abre);
  return d > 0 ? d : d + 1440;
}

export function deIfood(turnos: TurnoIfood[]): Turno[] {
  return turnos
    .filter((t) => DIAS_IFOOD.includes(t.dayOfWeek))
    .map((t) => ({ dia: t.dayOfWeek, abre: t.start.slice(0, 5), fecha: hora(minutos(t.start.slice(0, 5)) + t.duration) }))
    .sort((a, b) => DIAS_IFOOD.indexOf(a.dia) - DIAS_IFOOD.indexOf(b.dia) || a.abre.localeCompare(b.abre));
}

export function paraIfood(turnos: Turno[]): TurnoIfood[] {
  return turnos.map((t) => ({ dayOfWeek: t.dia, start: `${t.abre}:00`, duration: duracao(t) }));
}

/** Erro pra mostrar na tela, ou null. Confere sobreposição também na virada da noite. */
export function validarTurnos(turnos: unknown): string | null {
  if (!Array.isArray(turnos) || turnos.length === 0) return "Informe pelo menos um turno.";
  if (turnos.length > 50) return "Turnos demais.";
  const lista = turnos as Turno[];
  for (const t of lista) {
    if (!t || !DIAS_IFOOD.includes(t.dia)) return "Dia inválido.";
    if (!HORA.test(t.abre) || !HORA.test(t.fecha)) return `${NOME_DIA[t.dia]}: informe abertura e fechamento.`;
    if (t.abre === t.fecha) return `${NOME_DIA[t.dia]}: abertura e fechamento não podem ser iguais.`;
  }
  const SEMANA = 7 * 1440;
  const faixas = lista.map((t) => {
    const ini = DIAS_IFOOD.indexOf(t.dia) * 1440 + minutos(t.abre);
    return { t, ini, fim: ini + duracao(t) };
  });
  for (let i = 0; i < faixas.length; i++) {
    for (let j = i + 1; j < faixas.length; j++) {
      const a = faixas[i];
      const b = faixas[j];
      const cruza = [-SEMANA, 0, SEMANA].some((v) => a.ini < b.fim + v && b.ini + v < a.fim);
      if (cruza) return `${NOME_DIA[a.t.dia]} e ${NOME_DIA[b.t.dia]}: há turnos sobrepostos.`;
    }
  }
  return null;
}
