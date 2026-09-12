// America/Sao_Paulo é UTC-03:00 fixo (sem horário de verão desde 2019) —
// mesmo padrão usado em src/lib/format.ts e src/lib/data/dashboard.ts.
const FUSO = "America/Sao_Paulo";

export function dataSP(data: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: FUSO }).format(data);
}

export function inicioDoDiaSPemUTC(dataYYYYMMDD: string): Date {
  return new Date(`${dataYYYYMMDD}T03:00:00.000Z`);
}

export function addDias(data: Date, dias: number): Date {
  const nova = new Date(data);
  nova.setUTCDate(nova.getUTCDate() + dias);
  return nova;
}
