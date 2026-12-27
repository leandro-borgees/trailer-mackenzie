import { fusoDaLoja } from "@/lib/loja/horario";

export type Sumido = { cliente_id: string; ultimo_pedido_em: string };

const DIA = 86_400_000;

/** Quem recebe o aviso agora: passou do prazo (mas não há mais de 180 dias), ligou as notificações e
 * ainda não foi avisado desde o último pedido. */
export function escolher(clientes: Sumido[], inscritos: Set<string>, enviados: Sumido[], agora: Date, dias: number): Sumido[] {
  const chave = (s: Sumido) => `${s.cliente_id}|${Date.parse(s.ultimo_pedido_em)}`;
  const ja = new Set(enviados.map(chave));
  return clientes.filter((c) => {
    const parado = agora.getTime() - Date.parse(c.ultimo_pedido_em);
    return parado >= dias * DIA && parado <= 180 * DIA && inscritos.has(c.cliente_id) && !ja.has(chave(c));
  });
}

export function dentroDoHorario(agora: Date, uf: string | null): boolean {
  const hora = Number(new Intl.DateTimeFormat("en-GB", { timeZone: fusoDaLoja(uf), hour: "2-digit", hourCycle: "h23" }).format(agora));
  return hora >= 11 && hora < 20;
}
