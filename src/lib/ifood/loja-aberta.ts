import { createServiceRoleClient } from "@/lib/supabase/service-role";
import type { ConexaoId } from "@/lib/integracoes/conexoes";
import { ifoodFetch, ifoodPost } from "./client";
import { ErroIfood } from "./config";
import { fusoDoEstado, horaLocalSemFuso } from "./fuso";
import { lojaEstaAberta } from "@/lib/loja/horario";

export interface IntegracaoAberto {
  /** a conta (conexão) a que a pausa pertence */
  id: ConexaoId;
  loja_id: string;
  merchant_id: string;
  sincronizar_aberto: boolean;
  interrupcao_id: string | null;
  interrupcao_ate: string | null;
}

// A pausa dura 24 h (o iFood aceita de 1 min a 7 dias). Ao vencer, se a loja
// continua fechada aqui, a reconciliação cria outra no ciclo seguinte.
const DURACAO_PAUSA_MS = 24 * 60 * 60 * 1000;
// o iFood só aceita pausa que começa no futuro
const ATRASO_INICIO_MS = 30 * 1000;

/** (por conta) Mantém o iFood igual ao Trailler: loja fechada aqui (e sincronização ligada)
 * => pausa no iFood; loja aberta (ou sincronização desligada) => a pausa que NÓS
 * criamos é removida. Nunca mexe em horário nem em pausa criada pelo lojista lá.
 * Roda a cada ciclo do polling e é idempotente: como o iFood recusa remover uma
 * pausa recém-criada (409), a remoção simplesmente é tentada de novo no ciclo
 * seguinte. */
export async function reconciliarAberto(integracao: IntegracaoAberto): Promise<void> {
  const supabase = createServiceRoleClient();
  const { data: cfg } = await supabase
    .from("loja_config")
    .select("aberto, abertura_automatica, horario_funcionamento, endereco_uf")
    .eq("loja_id", integracao.loja_id)
    .maybeSingle();
  // "aberta" = chave manual + horário de funcionamento (quando a abertura automática está ligada)
  const aberto = cfg ? lojaEstaAberta(cfg) : true;

  const deveFechar = integracao.sincronizar_aberto && !aberto;
  const pausaViva =
    !!integracao.interrupcao_id && (!integracao.interrupcao_ate || new Date(integracao.interrupcao_ate).getTime() > Date.now());

  if (deveFechar) {
    if (!pausaViva) await criarPausa(integracao);
    return;
  }
  if (integracao.interrupcao_id) await removerPausa(integracao);
}

async function criarPausa(i: IntegracaoAberto) {
  const loja = await ifoodFetch<{ address?: { state?: string } }>(i.id, `/merchant/v1.0/merchants/${i.merchant_id}`);
  const fuso = fusoDoEstado(loja?.address?.state);

  const inicio = new Date(Date.now() + ATRASO_INICIO_MS);
  const fim = new Date(inicio.getTime() + DURACAO_PAUSA_MS);
  let criada: { id?: string };
  try {
    criada = await ifoodPost<{ id?: string }>(i.id, `/merchant/v1.0/merchants/${i.merchant_id}/interruptions`, {
      description: "Trailler: loja fechada",
      start: horaLocalSemFuso(inicio, fuso),
      end: horaLocalSemFuso(fim, fuso),
    });
  } catch (e) {
    // 409 = já existe uma pausa nesse período (feita à mão): a loja já está fechada lá
    if (e instanceof ErroIfood && e.statusOrigem === 409) return;
    throw e;
  }
  if (!criada?.id) throw new Error("O iFood não devolveu o id da pausa.");

  await createServiceRoleClient()
    .from("loja_integracoes")
    .update({ interrupcao_id: criada.id, interrupcao_ate: fim.toISOString() })
    .eq("id", i.id);
}

async function removerPausa(i: IntegracaoAberto) {
  try {
    await ifoodFetch(i.id, `/merchant/v1.0/merchants/${i.merchant_id}/interruptions/${i.interrupcao_id}`, { method: "DELETE" });
  } catch (e) {
    // 409 "recém-criada": tenta no próximo ciclo. 404: já não existe (venceu ou o lojista tirou).
    if (e instanceof ErroIfood && e.statusOrigem === 409) return;
    if (!(e instanceof ErroIfood && e.statusOrigem === 404)) throw e;
  }
  await createServiceRoleClient()
    .from("loja_integracoes")
    .update({ interrupcao_id: null, interrupcao_ate: null })
    .eq("id", i.id);
}
