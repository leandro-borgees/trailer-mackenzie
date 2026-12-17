// "Antes do pico": quanto cada produto costuma vender numa faixa de horário e se o saldo cobre.
// Puro (só `import type`). O tempo aqui é "minuto local": dias desde 1970 × 1440 + minutos desde 00:00,
// já no fuso da loja. Assim uma faixa que vira a meia-noite é só um intervalo contínuo.
//
// Metodologia:
//  1. Turnos comparáveis: a mesma faixa, no mesmo dia da semana, nas últimas SEMANAS semanas.
//  2. Um turno só conta se houve operação (algum pedido pago da loja a até MARGEM_OPERACAO da faixa).
//     Operou e o produto não vendeu = turno com zero.
//  3. Ficam de fora: turno anterior ao cadastro do produto e turno sem venda em que o saldo estava zerado.
//  4. Com MIN_TURNOS ou mais, a faixa estimada vai do 1º quartil (arredondado pra baixo) ao
//     3º quartil (pra cima): é a metade central dos turnos parecidos.
import type { DiaHorario } from "@/lib/loja/horario";

export const SEMANAS = 8;
export const MIN_TURNOS = 4;
const DURACAO_FAIXA = 120;
const MARGEM_OPERACAO = 6 * 60;
const DIA = 1440;

export interface ProdutoPico {
  id: string;
  nome: string;
  saldo: number;
  reservado: number;
  minimo: number | null;
  /** minuto local do cadastro do produto */
  criadoEm: number;
  /** minuto local em que o controle de estoque foi ligado (antes disso não se sabe se havia saldo) */
  controleDesde: number;
  /** [minuto local, unidades] das vendas pagas e vinculadas */
  vendas: [number, number][];
  /** [minuto local, saldo depois] das movimentações, em ordem */
  saldos: [number, number][];
}

export interface Faixa {
  ini: number;
  fim: number;
}

export function minutoLocal(quando: Date | string | number, fuso: string): number {
  const p = new Intl.DateTimeFormat("en-US", {
    timeZone: fuso,
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "numeric",
    hourCycle: "h23",
  }).formatToParts(new Date(quando));
  const v = (t: string) => Number(p.find((x) => x.type === t)!.value);
  return Date.UTC(v("year"), v("month") - 1, v("day"), v("hour"), v("minute")) / 60_000;
}

const emMinutos = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
};

/** Faixas de 2 h (de hora em hora) dentro do expediente, das que ainda não acabaram até 7 dias à frente.
 *  `horario` null = loja sem horário cadastrado: oferece 10h–24h. */
export function faixasDisponiveis(horario: DiaHorario[] | null, agora: number): Faixa[] {
  const hoje = Math.floor(agora / DIA);
  const faixas: Faixa[] = [];
  // começa ontem: o expediente de ontem pode ter virado a noite
  for (let d = hoje - 1; d < hoje + 7; d++) {
    const semana = new Date(d * 86_400_000).getUTCDay();
    const dia = horario ? horario.find((h) => h.dia === semana) : { ativo: true, abre: "10:00", fecha: "00:00" };
    if (!dia?.ativo) continue;
    const abre = emMinutos(dia.abre);
    let fecha = emMinutos(dia.fecha);
    if (fecha <= abre) fecha += DIA;
    const ultimo = Math.max(abre, fecha - DURACAO_FAIXA);
    for (let ini = abre; ini <= ultimo; ini += 60) {
      const f = { ini: d * DIA + ini, fim: d * DIA + Math.min(ini + DURACAO_FAIXA, fecha) };
      if (f.fim > agora) faixas.push(f);
    }
  }
  return faixas;
}

const houveOperacao = (pedidos: number[], f: Faixa) => pedidos.some((t) => t >= f.ini - MARGEM_OPERACAO && t < f.fim + MARGEM_OPERACAO);

function turnosDaLoja(pedidos: number[], f: Faixa): Faixa[] {
  const turnos: Faixa[] = [];
  for (let k = 1; k <= SEMANAS; k++) {
    const t = { ini: f.ini - k * 7 * DIA, fim: f.fim - k * 7 * DIA };
    if (houveOperacao(pedidos, t)) turnos.push(t);
  }
  return turnos;
}

/** Próxima faixa de maior movimento: entre as do primeiro dia com faixa futura, a de maior média de pedidos.
 *  null quando não há histórico pra afirmar isso. */
export function picoSugerido(faixas: Faixa[], pedidos: number[], agora: number): Faixa | null {
  const futuras = faixas.filter((f) => f.ini > agora || f.fim > agora);
  if (!futuras.length) return null;
  const porDia = new Map<number, Faixa[]>();
  for (const f of futuras) {
    const d = Math.floor(f.ini / DIA);
    porDia.set(d, [...(porDia.get(d) ?? []), f]);
  }
  for (const doDia of porDia.values()) {
    let melhor: Faixa | null = null;
    let maior = 0;
    for (const f of doDia) {
      const turnos = turnosDaLoja(pedidos, f);
      if (turnos.length < MIN_TURNOS) continue;
      const media = turnos.reduce((s, t) => s + pedidos.filter((p) => p >= t.ini && p < t.fim).length, 0) / turnos.length;
      if (media > maior) {
        maior = media;
        melhor = f;
      }
    }
    if (melhor) return melhor;
  }
  return null;
}

function quantil(ordenados: number[], q: number): number {
  const pos = (ordenados.length - 1) * q;
  const base = Math.floor(pos);
  const prox = ordenados[base + 1] ?? ordenados[base];
  return ordenados[base] + (prox - ordenados[base]) * (pos - base);
}

function saldoEm(p: ProdutoPico, t: number): number | null {
  let saldo: number | null = null;
  for (const [quando, depois] of p.saldos) {
    if (quando > t) break;
    saldo = depois;
  }
  return saldo;
}

const vendidoEm = (p: ProdutoPico, ini: number, fim: number) => p.vendas.reduce((s, [t, q]) => (t >= ini && t < fim ? s + q : s), 0);

/** Unidades vendidas em cada turno comparável que vale pra este produto. */
export function amostras(p: ProdutoPico, pedidos: number[], f: Faixa): { valores: number[]; semControle: number } {
  const valores: number[] = [];
  let semControle = 0;
  for (const t of turnosDaLoja(pedidos, f)) {
    if (t.ini < p.criadoEm) continue;
    const vendido = vendidoEm(p, t.ini, t.fim);
    const saldo = saldoEm(p, t.ini);
    if (vendido === 0 && saldo !== null && saldo <= 0) continue;
    if (t.ini < p.controleDesde) semControle++;
    valores.push(vendido);
  }
  return { valores: valores.sort((a, b) => a - b), semControle };
}

export type Estado = "falta" | "pode_faltar" | "suficiente" | "insuficiente";

export function classificar(disponivel: number, min: number, max: number): Exclude<Estado, "insuficiente"> {
  if (disponivel >= max) return "suficiente";
  return disponivel < min ? "falta" : "pode_faltar";
}

export interface ItemPico {
  id: string;
  nome: string;
  estado: Estado;
  saldo: number;
  reservado: number;
  disponivel: number;
  minimo: number | null;
  turnos: number;
  /** faixa estimada de unidades; null com histórico insuficiente */
  previsto: { min: number; max: number } | null;
  /** o que costuma sair de agora até a faixa começar; null = sem base, comparação é com o saldo de agora */
  antesDaFaixa: number | null;
  /** saldo usado na comparação (disponível menos `antesDaFaixa`) */
  comparado: number;
  /** turnos contados de antes de o controle de estoque existir (não se sabe se havia produto) */
  turnosSemControle: number;
}

export function avaliarProduto(p: ProdutoPico, pedidos: number[], faixa: Faixa, agora: number): ItemPico {
  // faixa em andamento: só interessa o que ainda falta dela
  const alvo = { ini: Math.max(faixa.ini, agora), fim: faixa.fim };
  const { valores, semControle } = amostras(p, pedidos, alvo);
  const disponivel = p.saldo - p.reservado;
  const base = {
    id: p.id,
    nome: p.nome,
    saldo: p.saldo,
    reservado: p.reservado,
    disponivel,
    minimo: p.minimo,
    turnos: valores.length,
    turnosSemControle: semControle,
  };
  if (valores.length < MIN_TURNOS) return { ...base, estado: "insuficiente", previsto: null, antesDaFaixa: null, comparado: disponivel };

  let antesDaFaixa: number | null = faixa.ini <= agora ? 0 : null;
  if (faixa.ini > agora && faixa.ini - agora < DIA) {
    const antes = amostras(p, pedidos, { ini: agora, fim: faixa.ini }).valores;
    if (antes.length >= MIN_TURNOS) antesDaFaixa = Math.round(quantil(antes, 0.5));
  }
  const previsto = { min: Math.floor(quantil(valores, 0.25)), max: Math.ceil(quantil(valores, 0.75)) };
  const comparado = disponivel - (antesDaFaixa ?? 0);
  return { ...base, estado: classificar(comparado, previsto.min, previsto.max), previsto, antesDaFaixa, comparado };
}

const PESO: Record<Estado, number> = { falta: 0, pode_faltar: 1, insuficiente: 2, suficiente: 3 };

export function avaliar(produtos: ProdutoPico[], pedidos: number[], faixa: Faixa, agora: number): ItemPico[] {
  return produtos
    .map((p) => avaliarProduto(p, pedidos, faixa, agora))
    .sort(
      (a, b) =>
        PESO[a.estado] - PESO[b.estado] ||
        (b.previsto ? b.previsto.max - b.comparado : 0) - (a.previsto ? a.previsto.max - a.comparado : 0) ||
        a.nome.localeCompare(b.nome, "pt-BR"),
    );
}

export const emRisco = (i: ItemPico) => i.estado === "falta" || i.estado === "pode_faltar";

const hora = (min: number) => {
  const m = ((min % DIA) + DIA) % DIA;
  return m % 60 ? `${Math.floor(m / 60)}h${String(m % 60).padStart(2, "0")}` : `${Math.floor(m / 60)}h`;
};
const SEMANA = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];

/** "Hoje, 19h–21h" / "Amanhã, 12h–14h" / "Sex, 19h–21h" */
export function rotuloFaixa(f: Faixa, agora: number): string {
  const d = Math.floor(f.ini / DIA);
  const delta = d - Math.floor(agora / DIA);
  const nome = SEMANA[new Date(d * 86_400_000).getUTCDay()];
  const dia = delta === 0 ? "Hoje" : delta === -1 ? "Ontem" : delta === 1 ? "Amanhã" : nome[0].toUpperCase() + nome.slice(1);
  return `${dia}, ${hora(f.ini)}–${hora(f.fim)}`;
}
