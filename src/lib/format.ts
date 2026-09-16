export function formatMoney(valor: number): string {
  return "R$ " + valor.toFixed(2).replace(".", ",");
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
