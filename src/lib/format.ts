/** "R$ 1.234,50"; o sinal vem antes do R$ e zero nunca sai negativo. Espaço comum (não NBSP). */
export function formatMoney(valor: number): string {
  const centavos = Math.round(valor * 100);
  const texto = (Math.abs(centavos) / 100).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `${centavos < 0 ? "-" : ""}R$ ${texto}`;
}

/** plural(1, "cliente", "clientes") -> "1 cliente". */
export function plural(n: number, um: string, varios: string): string {
  return `${n.toLocaleString("pt-BR")} ${n === 1 ? um : varios}`;
}

/** Minutos em texto curto: "12 min", "3 h 5 min", "2 dias". */
export function duracao(min: number): string {
  if (min < 60) return `${min} min`;
  if (min < 1440) return min % 60 ? `${Math.floor(min / 60)} h ${min % 60} min` : `${min / 60} h`;
  return plural(Math.floor(min / 1440), "dia", "dias");
}

export function formatNomeItemPedido(nome: string, tamanhoNome: string | null): string {
  return tamanhoNome ? `${nome} (${tamanhoNome})` : nome;
}

// Fuso fixo (não o do ambiente) — o Trailler só opera na Vila Mackenzie, e
// deixar isso variar por ambiente é o que causa mismatch de hidratação entre
// servidor e cliente quando os dois rodam em fusos diferentes.
const FUSO = "America/Sao_Paulo";

export function formatDataHora(iso: string): string {
  return new Intl.DateTimeFormat("pt-BR", {
    timeZone: FUSO,
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(iso));
}

export function formatHora(iso: string): string {
  return new Intl.DateTimeFormat("pt-BR", {
    timeZone: FUSO,
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(iso));
}
