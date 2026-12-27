import { fusoDaLoja, lojaEstaAberta, type DiaHorario } from "@/lib/loja/horario";

export type ConfigAgenda = { ativo: boolean; antecedenciaMin: number; dias: number; horario: DiaHorario[]; uf: string | null };
export type Horario = { iso: string; rotulo: string };

const MEIA_HORA = 1_800_000;

/** Os horários que o cliente pode escolher. A mesma regra é conferida no banco (criar_pedido_agendado). */
export function horariosParaAgendar(cfg: ConfigAgenda | null, agora: Date = new Date()): Horario[] {
  if (!cfg?.ativo) return [];
  const timeZone = fusoDaLoja(cfg.uf);
  const dia = new Intl.DateTimeFormat("pt-BR", { timeZone, day: "2-digit", month: "2-digit" });
  const semana = new Intl.DateTimeFormat("pt-BR", { timeZone, weekday: "short" });
  const hora = new Intl.DateTimeFormat("pt-BR", { timeZone, hour: "2-digit", minute: "2-digit" });
  const hoje = dia.format(agora), amanha = dia.format(agora.getTime() + 86_400_000);
  const lista: Horario[] = [];
  const fim = agora.getTime() + cfg.dias * 86_400_000;
  for (let t = Math.ceil((agora.getTime() + cfg.antecedenciaMin * 60_000) / MEIA_HORA) * MEIA_HORA; t <= fim; t += MEIA_HORA) {
    const quando = new Date(t);
    if (!lojaEstaAberta({ aberto: true, abertura_automatica: true, horario_funcionamento: cfg.horario, endereco_uf: cfg.uf }, quando)) continue;
    const d = dia.format(quando);
    const rotulo = d === hoje ? "hoje" : d === amanha ? "amanhã" : `${semana.format(quando).replace(".", "")} ${d}`;
    lista.push({ iso: quando.toISOString(), rotulo: `${rotulo} ${hora.format(quando)}` });
  }
  return lista;
}
