import { createServiceRoleClient } from "@/lib/supabase/service-role";

// Uma CONEXÃO é uma loja externa (iFood ou 99Food) ligada a uma loja do Trailler: uma linha de `loja_integracoes`.
// O `id` dela é a identidade estável. Todas as chamadas externas e ações sobre pedido partem DESTE id,
// nunca de "a integração da loja" (que deixa de ser única).
// Só servidor.

declare const marcaConexao: unique symbol;
/** id de `loja_integracoes`. O tipo existe pra o compilador recusar um `lojaId` passado no lugar dele. */
export type ConexaoId = string & { readonly [marcaConexao]: true };

export function comoConexaoId(id: string): ConexaoId {
  return id as ConexaoId;
}

export type Provedor = "ifood" | "99food";

export interface Conexao {
  id: ConexaoId;
  loja_id: string;
  provedor: Provedor;
  status: "desconectada" | "aguardando_autorizacao" | "conectada" | "erro";
  merchant_id: string | null;
  merchant_nome: string | null;
  nome_curto: string | null;
  app_shop_id: string | null;
  autorizacao_id: string | null;
  auto_confirmar: boolean;
  sincronizar_aberto: boolean;
  interrupcao_id: string | null;
  interrupcao_ate: string | null;
}

export const COLUNAS_CONEXAO =
  "id, loja_id, provedor, status, merchant_id, merchant_nome, nome_curto, app_shop_id, autorizacao_id, auto_confirmar, sincronizar_aberto, interrupcao_id, interrupcao_ate";

export class ErroConexao extends Error {
  constructor(
    message: string,
    public status: number = 409,
  ) {
    super(message);
    this.name = "ErroConexao";
  }
}

export async function conexaoPorId(id: string): Promise<Conexao | null> {
  const { data, error } = await createServiceRoleClient().from("loja_integracoes").select(COLUNAS_CONEXAO).eq("id", id).maybeSingle();
  if (error) throw error;
  return (data as Conexao | null) ?? null;
}

/** Conexão que pertence mesmo à loja informada (o id pode vir do navegador). */
export async function exigirConexaoDaLoja(id: string, lojaId: string, provedor?: Provedor): Promise<Conexao> {
  const c = await conexaoPorId(id);
  if (!c || c.loja_id !== lojaId || (provedor && c.provedor !== provedor)) {
    throw new ErroConexao("Conta não encontrada nesta loja.", 404);
  }
  return c;
}

export async function conexoesDaLoja(lojaId: string, provedor: Provedor): Promise<Conexao[]> {
  const { data, error } = await createServiceRoleClient()
    .from("loja_integracoes")
    .select(COLUNAS_CONEXAO)
    .eq("loja_id", lojaId)
    .eq("provedor", provedor)
    .order("criado_em", { ascending: true });
  if (error) throw error;
  return (data ?? []) as Conexao[];
}

export const MENSAGEM_ORIGEM_AMBIGUA =
  "Este pedido é antigo e não tem a conta de origem comprovada. Como a loja tem mais de uma conta, o painel não envia ação ao marketplace: resolva a ligação em Integrações.";

/** Conta de onde o pedido veio, SEMPRE a gravada no pedido (`pedidos.integracao_id`). Pedido antigo sem ligação
 * só é aceito quando a loja nunca teve mais de uma conta daquele canal (então não há como errar); com 2+ contas
 * a ação externa é recusada, nunca "a primeira que aparecer". */
export async function conexaoDoPedido(pedido: {
  loja_id: string;
  origem: string;
  integracao_id?: string | null;
}): Promise<Conexao> {
  if (pedido.origem !== "ifood" && pedido.origem !== "99food") {
    throw new ErroConexao("Este pedido não veio de um marketplace.", 400);
  }
  if (pedido.integracao_id) return exigirConexaoDaLoja(pedido.integracao_id, pedido.loja_id, pedido.origem);
  const todas = await conexoesDaLoja(pedido.loja_id, pedido.origem);
  if (todas.length === 1) return todas[0];
  throw new ErroConexao(MENSAGEM_ORIGEM_AMBIGUA, 409);
}
