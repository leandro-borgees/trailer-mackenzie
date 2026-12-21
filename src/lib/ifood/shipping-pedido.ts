// Dados do pedido do site para o Shipping do iFood. Só servidor.
import type { SupabaseClient } from "@supabase/supabase-js";
import { conexoesDaLoja, exigirConexaoDaLoja, ErroConexao, type Conexao } from "@/lib/integracoes/conexoes";
import { createServiceRoleClient } from "@/lib/supabase/service-role";
import type { EntradaPedidoExterno } from "./shipping-corpo";

export interface PedidoParaEntrega {
  id: string;
  loja_id: string;
  cliente_id: string | null;
  origem: string;
  tipo_entrega: string | null;
  status: string;
  entrega_status: string | null;
  endereco_entrega: { cep?: string; logradouro?: string; numero?: string; complemento?: string | null; bairro?: string | null; cidade?: string; uf?: string; referencia?: string | null; lat?: number; lng?: number } | null;
  taxa_entrega: number | null;
  pronto_estimado_em: string | null;
  entrega_dados: { ifood?: DadosIfoodEntrega } | null;
}

/** O que guardamos em `pedidos.entrega_dados.ifood` (o cliente lê: sem telefone nem dado de cobrança). */
export interface DadosIfoodEntrega {
  id?: string;
  estado?: string;
  conexaoId?: string;
  quoteId?: string;
  valorFrete?: number;
  trackingUrl?: string | null;
  codigo?: string;
  endereco?: string;
  enderecoPedidoEm?: string;
  confianca?: string | null;
  localizacao?: { lat: number; lng: number; previstoEm: string | null } | null;
  erro?: string;
  atualizado_em?: string;
}

/** Lê o pedido com a SESSÃO do usuário (a RLS só devolve pedido de loja que ele administra). */
export async function lerPedidoParaEntrega(supabase: SupabaseClient, pedidoId: string): Promise<PedidoParaEntrega | null> {
  const { data } = await supabase
    .from("pedidos")
    .select("id, loja_id, cliente_id, origem, tipo_entrega, status, entrega_status, endereco_entrega, taxa_entrega, pronto_estimado_em, entrega_dados")
    .eq("id", pedidoId)
    .maybeSingle();
  return (data as PedidoParaEntrega | null) ?? null;
}

/** Conta do iFood que faz a entrega: a já gravada no pedido; senão a única conectada da loja. Com 2 ou mais, exige a escolhida. */
export async function contaDaEntrega(pedido: PedidoParaEntrega, conexaoEscolhida?: string): Promise<Conexao> {
  const gravada = pedido.entrega_dados?.ifood?.conexaoId ?? conexaoEscolhida;
  if (gravada) {
    const c = await exigirConexaoDaLoja(gravada, pedido.loja_id, "ifood");
    return validar(c);
  }
  const conectadas = (await conexoesDaLoja(pedido.loja_id, "ifood")).filter((c) => c.status === "conectada" && c.merchant_id);
  if (conectadas.length === 0) throw new ErroConexao("Conecte uma conta do iFood em Integrações para chamar o entregador.", 409);
  if (conectadas.length > 1) throw new ErroConexao("A loja tem mais de uma conta do iFood. Escolha a conta que fará a entrega.", 409);
  return validar(conectadas[0]);
}

function validar(c: Conexao): Conexao {
  if (c.status !== "conectada" || !c.merchant_id) throw new ErroConexao("A conta do iFood está desconectada. Reconecte em Integrações.", 409);
  return c;
}

/** Pedido do site que já pode chamar entregador: entrega, pago, ainda sem saída. */
export function podeChamarEntregador(p: PedidoParaEntrega): string | null {
  if (p.origem !== "proprio" || p.tipo_entrega !== "entrega") return "Só pedido de entrega feito pelo site chama o entregador do iFood.";
  if (!["em_preparo", "recebido", "finalizado"].includes(p.status)) return "O pedido precisa estar pago e em andamento.";
  if ((p.entrega_status ?? "aguardando_despacho") !== "aguardando_despacho") return "Este pedido já saiu para entrega.";
  const estado = p.entrega_dados?.ifood?.estado;
  if (estado && !["cancelada", "falhou"].includes(estado)) return "Já existe um entregador do iFood chamado para este pedido.";
  return null;
}

/** Junta tudo que o `POST .../orders` precisa. Telefone e nome vêm do perfil (service role), nunca do navegador. */
export async function entradaDoPedidoExterno(pedido: PedidoParaEntrega, quoteId: string): Promise<EntradaPedidoExterno> {
  const sr = createServiceRoleClient();
  const [{ data: itens }, { data: perfil }, { data: cfg }] = await Promise.all([
    sr.from("pedido_itens").select("id, nome_produto_no_momento, tamanho_nome, quantidade, preco_no_momento").eq("pedido_id", pedido.id),
    pedido.cliente_id ? sr.from("perfis").select("nome, sobrenome, celular").eq("id", pedido.cliente_id).maybeSingle() : Promise.resolve({ data: null }),
    sr.from("loja_config").select("tempo_preparo_minutos").eq("loja_id", pedido.loja_id).maybeSingle(),
  ]);
  const e = pedido.endereco_entrega;
  if (!e || typeof e.lat !== "number" || typeof e.lng !== "number") throw new Error("O endereço do pedido não tem localização (latitude/longitude).");

  // chama o entregador só quando o pedido estiver para ficar pronto (previsão gravada no pagamento; senão o tempo de preparo da loja)
  const previsto = pedido.pronto_estimado_em ? new Date(pedido.pronto_estimado_em).getTime() : null;
  const restante = previsto !== null ? Math.max(0, Math.round((previsto - Date.now()) / 1000)) : ((cfg?.tempo_preparo_minutos as number | undefined) ?? 20) * 60;

  return {
    nome: perfil ? `${perfil.nome} ${perfil.sobrenome}`.trim() : "Cliente",
    celular: (perfil?.celular as string | undefined) ?? null,
    endereco: { cep: e.cep ?? "", logradouro: e.logradouro ?? "", numero: e.numero ?? "", complemento: e.complemento, referencia: e.referencia, bairro: e.bairro, cidade: e.cidade ?? "", uf: e.uf ?? "", lat: e.lat, lng: e.lng },
    itens: (itens ?? []).map((i) => ({
      id: i.id as string,
      nome: i.tamanho_nome ? `${i.nome_produto_no_momento} (${i.tamanho_nome})` : (i.nome_produto_no_momento as string),
      quantidade: i.quantidade as number,
      precoUnitario: Number(i.preco_no_momento),
    })),
    taxaEntrega: Number(pedido.taxa_entrega ?? 0),
    quoteId,
    preparoSegundos: restante,
    codigoCurto: pedido.id.replace(/-/g, "").slice(0, 4).toUpperCase(),
  };
}
