import { createServiceRoleClient } from "@/lib/supabase/service-role";
import { multiplasContasLiberadas, MENSAGEM_SEGUNDA_CONTA_INDISPONIVEL } from "@/lib/integracoes/liberacao";
import { ehMerchantDuplicado } from "./merchant-duplicado";

export interface MerchantLiberado {
  id: string;
  name: string;
}

export interface SessaoConexao {
  id: string;
  loja_id: string;
  conexao_id: string | null;
  autorizacao_id: string | null;
  authorization_code_verifier: string | null;
  expira_em: string | null;
  merchants_pendentes: MerchantLiberado[] | null;
}

export async function lerSessao(sessaoId: unknown, lojaId: string): Promise<SessaoConexao | null> {
  if (typeof sessaoId !== "string" || !sessaoId) return null;
  const { data } = await createServiceRoleClient()
    .from("integracao_sessoes")
    .select("id, loja_id, conexao_id, autorizacao_id, authorization_code_verifier, expira_em, merchants_pendentes")
    .eq("id", sessaoId)
    .eq("loja_id", lojaId)
    .eq("provedor", "ifood")
    .maybeSingle();
  return (data as SessaoConexao | null) ?? null;
}

export interface ResultadoConexao {
  conectadas: { conexaoId: string; merchantId: string }[];
  /** lojas do iFood já ligadas a OUTRA loja do Trailler ou a outra conta (índice único) */
  duplicadas: string[];
  /** erro que impede tudo (ex.: segunda conta sem a migration) */
  bloqueio?: string;
}

/** Liga à loja do Trailler as lojas do iFood escolhidas, usando o login (autorização) da sessão. Cada loja do
 * iFood vira UMA conta (linha de loja_integracoes). Reaproveita a conta que já tem esse merchant (reconexão), a
 * conta que está sendo reautorizada, ou uma linha antiga sem loja do iFood; só então cria uma conta nova. */
export async function conectarMerchants(sessao: SessaoConexao, merchants: MerchantLiberado[]): Promise<ResultadoConexao> {
  const supabase = createServiceRoleClient();
  const agora = new Date().toISOString();
  const resultado: ResultadoConexao = { conectadas: [], duplicadas: [] };
  if (!sessao.autorizacao_id) return { ...resultado, bloqueio: "Conexão em andamento sem autorização." };

  const { data: contas } = await supabase.from("loja_integracoes").select("id, merchant_id, status").eq("loja_id", sessao.loja_id).eq("provedor", "ifood");
  const existentes = (contas ?? []) as { id: string; merchant_id: string | null; status: string }[];
  const liberado = await multiplasContasLiberadas();

  // Reautorizar: só a conta alvo, e só se o login enxerga a mesma loja do iFood dela.
  if (sessao.conexao_id) {
    const alvo = existentes.find((c) => c.id === sessao.conexao_id);
    if (!alvo) return { ...resultado, bloqueio: "Conta não encontrada." };
    if (alvo.merchant_id && !merchants.some((m) => m.id === alvo.merchant_id)) {
      return { ...resultado, bloqueio: "Este login do iFood não enxerga a loja desta conta. Entre com o login certo." };
    }
    const merchant = merchants.find((m) => m.id === alvo.merchant_id) ?? merchants[0];
    const { error } = await supabase
      .from("loja_integracoes")
      .update({ autorizacao_id: sessao.autorizacao_id, status: "conectada", merchant_id: merchant.id, merchant_nome: merchant.name, ultimo_erro: null, atualizado_em: agora })
      .eq("id", alvo.id);
    if (ehMerchantDuplicado(error)) return { ...resultado, duplicadas: [merchant.id] };
    if (error) throw error;
    return { ...resultado, conectadas: [{ conexaoId: alvo.id, merchantId: merchant.id }] };
  }

  const livres = existentes.filter((c) => !c.merchant_id);
  for (const m of merchants) {
    const mesmo = existentes.find((c) => c.merchant_id === m.id);
    let alvoId = mesmo?.id ?? livres.shift()?.id ?? null;

    if (!alvoId && !liberado && existentes.length > 0) return { ...resultado, bloqueio: MENSAGEM_SEGUNDA_CONTA_INDISPONIVEL };

    if (alvoId) {
      const { error } = await supabase
        .from("loja_integracoes")
        .update({ autorizacao_id: sessao.autorizacao_id, status: "conectada", merchant_id: m.id, merchant_nome: m.name, ultimo_erro: null, atualizado_em: agora })
        .eq("id", alvoId);
      if (ehMerchantDuplicado(error)) {
        resultado.duplicadas.push(m.id);
        continue;
      }
      if (error) throw error;
    } else {
      const { data, error } = await supabase
        .from("loja_integracoes")
        .insert({ loja_id: sessao.loja_id, provedor: "ifood", status: "conectada", merchant_id: m.id, merchant_nome: m.name, autorizacao_id: sessao.autorizacao_id })
        .select("id")
        .single();
      if (ehMerchantDuplicado(error)) {
        resultado.duplicadas.push(m.id);
        continue;
      }
      if (error) throw error;
      alvoId = data.id as string;
    }
    resultado.conectadas.push({ conexaoId: alvoId, merchantId: m.id });
  }
  return resultado;
}

/** Fecha o fluxo: apaga a sessão. Se a autorização ficou sem nenhuma conta (todas duplicadas), apaga também. */
export async function encerrarSessao(sessao: SessaoConexao): Promise<void> {
  const supabase = createServiceRoleClient();
  await supabase.from("integracao_sessoes").delete().eq("id", sessao.id);
  if (sessao.autorizacao_id) await apagarAutorizacaoSemUso(sessao.autorizacao_id);
}

/** Apaga o login (tokens) quando nenhuma conta nem sessão usa mais. Nunca revoga um login que ainda atende outra conta. */
export async function apagarAutorizacaoSemUso(autorizacaoId: string): Promise<void> {
  const supabase = createServiceRoleClient();
  const [{ count: contas }, { count: sessoes }] = await Promise.all([
    supabase.from("loja_integracoes").select("id", { count: "exact", head: true }).eq("autorizacao_id", autorizacaoId).neq("status", "desconectada"),
    supabase.from("integracao_sessoes").select("id", { count: "exact", head: true }).eq("autorizacao_id", autorizacaoId),
  ]);
  if ((contas ?? 0) === 0 && (sessoes ?? 0) === 0) {
    await supabase.from("loja_integracoes").update({ autorizacao_id: null }).eq("autorizacao_id", autorizacaoId);
    await supabase.from("integracao_autorizacoes").delete().eq("id", autorizacaoId);
  }
}
