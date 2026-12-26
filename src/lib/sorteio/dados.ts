// Leituras do sorteio (só servidor).
import { modoDemo } from "@/lib/mock/demo/modo";
import { addDias, inicioDoDiaSPemUTC } from "@/lib/fuso";
import type { PedidoSorteio } from "./regras";

export interface Sorteio {
  id: string;
  premio: string;
  inicio: string;
  fim: string;
  participantes: number;
  total_chances: number;
  numero_sorteado: number;
  ganhador_nome: string;
  ganhador_celular: string | null;
  autorizacao: string | null;
  entregue_em: string | null;
  criado_em: string;
}

const STATUS_PAGOS = ["recebido", "em_preparo", "finalizado", "retirado"];
const PAGINA = 1000;

export async function pedidosDoPeriodo(lojaId: string, inicio: string, fim: string): Promise<PedidoSorteio[]> {
  const de = inicioDoDiaSPemUTC(inicio).toISOString();
  const ate = addDias(inicioDoDiaSPemUTC(fim), 1).toISOString();
  if (modoDemo) {
    const demo = (await import("@/lib/mock/demo/gestao")).demoRelatorio();
    return demo.filter((p) => p.origem === "proprio" && p.criado_em >= de && p.criado_em < ate).map((p) => ({ cliente_id: p.cliente_id ?? null, valor_total: p.valor_total }));
  }
  const { createClient } = await import("@/lib/supabase/server");
  const supabase = await createClient();
  const saida: PedidoSorteio[] = [];
  for (let i = 0; ; i += PAGINA) {
    const { data, error } = await supabase
      .from("pedidos")
      .select("cliente_id, valor_total")
      .eq("loja_id", lojaId)
      .eq("origem", "proprio")
      .in("status", STATUS_PAGOS)
      .eq("recebimento_pendente", false)
      .not("cliente_id", "is", null)
      .gte("criado_em", de)
      .lt("criado_em", ate)
      .order("id")
      .range(i, i + PAGINA - 1);
    if (error) throw error;
    saida.push(...(data ?? []).map((p) => ({ cliente_id: p.cliente_id as string, valor_total: Number(p.valor_total) })));
    if ((data?.length ?? 0) < PAGINA) return saida;
  }
}

/** null = a tabela ainda não existe no banco (ou não deu pra ler): a tela avisa e não sorteia. */
export async function getSorteios(lojaId: string): Promise<Sorteio[] | null> {
  if (modoDemo) return [];
  const { createClient } = await import("@/lib/supabase/server");
  const { data, error } = await (await createClient())
    .from("sorteios")
    .select("id, premio, inicio, fim, participantes, total_chances, numero_sorteado, ganhador_nome, ganhador_celular, autorizacao, entregue_em, criado_em")
    .eq("loja_id", lojaId)
    .order("criado_em", { ascending: false })
    .limit(50);
  if (error) {
    console.error("sorteios:", error.message);
    return null;
  }
  return (data ?? []).map((s) => ({ ...s, participantes: (s.participantes as unknown[]).length }) as Sorteio);
}
