// Horário de funcionamento da loja (sem "use client": usado no servidor e no client).
// Formato guardado em loja_config.horario_funcionamento (ver migration
// 2026-09-30_loja_dados_horario.sql).

export interface DiaHorario {
  dia: number; // 0 = domingo … 6 = sábado
  ativo: boolean;
  abre: string; // "HH:MM"
  fecha: string; // "HH:MM"; se <= abre, o expediente vai até o dia seguinte
}

export const NOMES_DIAS = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];

const FUSOS_POR_UF: Record<string, string> = {
  AC: "America/Rio_Branco",
  AM: "America/Manaus",
  RO: "America/Porto_Velho",
  RR: "America/Boa_Vista",
  MT: "America/Cuiaba",
  MS: "America/Campo_Grande",
};

/** Fuso da loja pela UF do endereço (Brasília pra todo o resto do país). */
export function fusoDaLoja(uf: string | null | undefined): string {
  return FUSOS_POR_UF[(uf ?? "").toUpperCase()] ?? "America/Sao_Paulo";
}

const HORA_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

export function horarioPadrao(): DiaHorario[] {
  return NOMES_DIAS.map((_, dia) => ({ dia, ativo: dia >= 1 && dia <= 6, abre: "18:00", fecha: "23:00" }));
}

/** Lê o jsonb do banco; devolve sempre 7 dias válidos (dia inválido vira fechado). */
export function normalizarHorario(bruto: unknown): DiaHorario[] {
  const base = horarioPadrao().map((d) => ({ ...d, ativo: false }));
  if (!Array.isArray(bruto)) return horarioPadrao();
  for (const item of bruto) {
    if (!item || typeof item !== "object") continue;
    const { dia, ativo, abre, fecha } = item as Partial<DiaHorario>;
    if (typeof dia !== "number" || !Number.isInteger(dia) || dia < 0 || dia > 6) continue;
    base[dia] = {
      dia,
      ativo: ativo === true && HORA_RE.test(abre ?? "") && HORA_RE.test(fecha ?? ""),
      abre: HORA_RE.test(abre ?? "") ? (abre as string) : "18:00",
      fecha: HORA_RE.test(fecha ?? "") ? (fecha as string) : "23:00",
    };
  }
  return base;
}

/** Erro de validação pra mostrar na tela, ou null se estiver tudo certo. */
export function validarHorario(horario: DiaHorario[]): string | null {
  for (const d of horario) {
    if (!d.ativo) continue;
    if (!HORA_RE.test(d.abre) || !HORA_RE.test(d.fecha)) return `${NOMES_DIAS[d.dia]}: informe abertura e fechamento.`;
    if (d.abre === d.fecha) return `${NOMES_DIAS[d.dia]}: abertura e fechamento não podem ser iguais.`;
  }
  if (!horario.some((d) => d.ativo)) return "Marque pelo menos um dia de funcionamento (ou desligue a abertura automática).";
  return null;
}

function paraMinutos(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
}

/** Dia da semana (0-6) e minutos desde 00:00 no fuso dado. */
function agoraNoFuso(agora: Date, timeZone: string): { dia: number; minutos: number } {
  const partes = new Intl.DateTimeFormat("en-US", { timeZone, weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(agora);
  const valor = (t: string) => partes.find((p) => p.type === t)!.value;
  const dia = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(valor("weekday"));
  return { dia, minutos: Number(valor("hour")) * 60 + Number(valor("minute")) };
}

/** Está dentro do expediente agora (considera o expediente de ontem que vira a noite). */
export function dentroDoHorario(horario: DiaHorario[], uf: string | null | undefined, agora: Date = new Date()): boolean {
  const { dia, minutos } = agoraNoFuso(agora, fusoDaLoja(uf));
  const hoje = horario[dia];
  if (hoje?.ativo) {
    const abre = paraMinutos(hoje.abre);
    const fecha = paraMinutos(hoje.fecha);
    if (fecha > abre ? minutos >= abre && minutos < fecha : minutos >= abre) return true;
  }
  const ontem = horario[(dia + 6) % 7];
  if (ontem?.ativo) {
    const abre = paraMinutos(ontem.abre);
    const fecha = paraMinutos(ontem.fecha);
    if (fecha <= abre && minutos < fecha) return true;
  }
  return false;
}

export interface ConfigAbertura {
  aberto: boolean; // chave manual
  abertura_automatica: boolean;
  horario_funcionamento: unknown;
  endereco_uf: string | null;
}

/** Regra única de "loja aberta agora": chave manual ligada E, com abertura
 * automática, dentro do horário. Com a automática desligada vale só a chave. */
export function lojaEstaAberta(cfg: ConfigAbertura, agora: Date = new Date()): boolean {
  if (!cfg.aberto) return false;
  if (!cfg.abertura_automatica) return true;
  return dentroDoHorario(normalizarHorario(cfg.horario_funcionamento), cfg.endereco_uf, agora);
}

/** "Hoje até 23:00" / "Abre hoje às 18:00" / "Abre seg às 18:00" / null se sem horário. */
export function resumoHorario(horario: DiaHorario[], uf: string | null | undefined, agora: Date = new Date()): string | null {
  const { dia } = agoraNoFuso(agora, fusoDaLoja(uf));
  if (dentroDoHorario(horario, uf, agora)) {
    const hoje = horario[dia];
    const d = hoje?.ativo && dentroDoHorarioDoDia(hoje, agora, uf) ? hoje : horario[(dia + 6) % 7];
    return d?.ativo ? `Aberto até ${d.fecha}` : null;
  }
  const { minutos } = agoraNoFuso(agora, fusoDaLoja(uf));
  for (let i = 0; i < 7; i++) {
    const d = horario[(dia + i) % 7];
    if (!d?.ativo) continue;
    if (i === 0 && paraMinutos(d.abre) <= minutos) continue;
    const quando = i === 0 ? "hoje" : i === 1 ? "amanhã" : NOMES_DIAS[d.dia].toLowerCase();
    return `Abre ${quando} às ${d.abre}`;
  }
  return null;
}

function dentroDoHorarioDoDia(d: DiaHorario, agora: Date, uf: string | null | undefined): boolean {
  const { minutos } = agoraNoFuso(agora, fusoDaLoja(uf));
  const abre = paraMinutos(d.abre);
  const fecha = paraMinutos(d.fecha);
  return fecha > abre ? minutos >= abre && minutos < fecha : minutos >= abre;
}
