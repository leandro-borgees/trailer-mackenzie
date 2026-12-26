// SÓ SERVIDOR: o que cada link sem login enxerga. Lista fechada de campos (service role passa pela RLS).
import { textoCobrar } from "@/lib/pagamento/na-entrega";
import { formatMoney } from "@/lib/format";
import { numeroCurto } from "@/lib/pedidos/codigo";
import { createServiceRoleClient } from "@/lib/supabase/service-role";
import { formatarEndereco, type EnderecoEntrega } from "@/lib/entrega/pedido";
import { calcularRota } from "@/lib/entrega/rota";
import { entregaIfoodAtiva, type DadosIfoodEntrega } from "@/lib/ifood/shipping-tipos";
import { modoDemo } from "@/lib/mock/demo/modo";

type Ponto = { lat: number; lng: number };

export interface Acompanhamento {
  numero: string;
  loja: string;
  telefoneLoja: string | null;
  estado: "preparando" | "pronto" | "rota" | "entregue" | "cancelado";
  criadoEm: string;
  previsao: string | null;
  saiuEm: string | null;
  concluidoEm: string | null;
  responsavel: string | null;
  itens: { quantidade: number; nome: string }[];
  pontoLoja: Ponto | null;
  destino: Ponto | null;
  entregador: (Ponto & { atualizado_em: string }) | null;
  rota: { linha: [number, number][]; km: number; min: number } | null;
  rastreioOficial: string | null;
}

export interface DadosEntregador extends Pick<Acompanhamento, "numero" | "loja" | "telefoneLoja" | "pontoLoja" | "destino" | "rota" | "itens"> {
  cliente: string;
  endereco: string;
  referencia: string | null;
  /** pedido a pagar na entrega: quanto cobrar e troco */
  cobrar: string | null;
  /** falso enquanto a migration de conclusão pelo link não foi aplicada */
  podeConcluir: boolean;
}

/** Endereço achado só pelo CEP pode cair no centro da cidade: não vira pino. */
export const pontoDe = (e: EnderecoEntrega | null | undefined): Ponto | null =>
  e && e.precisao !== "cep" && typeof e.lat === "number" && typeof e.lng === "number" ? { lat: e.lat, lng: e.lng } : null;

async function ler(pedidoId: string) {
  const db = createServiceRoleClient();
  const { data: p } = await db.from("pedidos").select("*, lojas(nome)").eq("id", pedidoId).maybeSingle();
  if (!p || p.tipo_entrega !== "entrega") return null;
  const [{ data: cfg }, { data: itens }] = await Promise.all([
    db.from("loja_config").select("loja_lat, loja_lng, telefone").eq("loja_id", p.loja_id).maybeSingle(),
    db.from("pedido_itens").select("quantidade, nome_produto_no_momento").eq("pedido_id", pedidoId),
  ]);
  return {
    db,
    p,
    base: {
      numero: numeroCurto(p),
      loja: (p.lojas as { nome: string } | null)?.nome ?? "",
      telefoneLoja: (cfg?.telefone as string | null)?.replace(/\D/g, "") || null,
      pontoLoja: cfg?.loja_lat != null && cfg.loja_lng != null ? { lat: Number(cfg.loja_lat), lng: Number(cfg.loja_lng) } : null,
      destino: pontoDe(p.endereco_entrega as EnderecoEntrega | null),
      itens: (itens ?? []).map((i) => ({ quantidade: Number(i.quantidade), nome: String(i.nome_produto_no_momento) })),
    },
  };
}

export async function acompanhamento(pedidoId: string): Promise<Acompanhamento | null> {
  const lido = await ler(pedidoId);
  if (!lido) return null;
  const { db, p, base } = lido;
  const estado: Acompanhamento["estado"] =
    p.status === "cancelado" ? "cancelado" : p.status === "retirado" ? "entregue" : p.status === "finalizado" ? (p.entrega_status === "a_caminho" ? "rota" : "pronto") : "preparando";
  let entregador: Acompanhamento["entregador"] = null;
  if (estado === "rota") {
    const { data } = await db.from("entrega_rastreio").select("lat, lng, atualizado_em").eq("pedido_id", pedidoId).maybeSingle();
    if (data) entregador = { lat: Number(data.lat), lng: Number(data.lng), atualizado_em: data.atualizado_em as string };
  }
  const acabou = estado === "entregue" || estado === "cancelado";
  const ifood = (p.entrega_dados as { ifood?: DadosIfoodEntrega } | null)?.ifood;
  return {
    ...base,
    // encerrado: sem mapa nem posição
    pontoLoja: acabou ? null : base.pontoLoja,
    destino: acabou ? null : base.destino,
    estado,
    criadoEm: p.criado_em,
    previsao: acabou ? null : (p.pronto_estimado_em ?? null),
    saiuEm: p.saiu_em ?? null,
    concluidoEm: p.concluido_em ?? null,
    responsavel: (p.entrega_dados as { responsavel?: string } | null)?.responsavel ?? null,
    entregador,
    rota: entregador && base.destino ? await calcularRota(entregador, base.destino) : null,
    rastreioOficial: !acabou && entregaIfoodAtiva(ifood) ? (ifood?.trackingUrl ?? null) : null,
  };
}

export async function dadosDoEntregador(pedidoId: string): Promise<DadosEntregador | null> {
  const lido = await ler(pedidoId);
  if (!lido) return null;
  const { db, p, base } = lido;
  // o endereço do cliente só aparece enquanto a entrega está na rua
  if (p.status !== "finalizado" || p.entrega_status !== "a_caminho" || !p.endereco_entrega) return null;
  const endereco = p.endereco_entrega as EnderecoEntrega;
  const [{ data: pos }, { data: perfil }, sonda] = await Promise.all([
    db.from("entrega_rastreio").select("lat, lng").eq("pedido_id", pedidoId).maybeSingle(),
    db.from("perfis").select("nome").eq("id", p.cliente_id).maybeSingle(),
    db.rpc("registrar_ocorrencia_entrega", { p_pedido: "00000000-0000-0000-0000-000000000000", p_motivo: "ausente" }),
  ]);
  const de = pos ? { lat: Number(pos.lat), lng: Number(pos.lng) } : base.pontoLoja;
  return {
    ...base,
    cliente: String(perfil?.nome ?? p.cliente_nome_externo ?? "Cliente").split(" ")[0],
    endereco: formatarEndereco(endereco),
    referencia: endereco.referencia ?? null,
    rota: de && base.destino ? await calcularRota(de, base.destino) : null,
    cobrar: p.recebimento_pendente ? textoCobrar(Number(p.valor_total), p.pagamento_metodo, p.troco_para, formatMoney) : null,
    // a pagar: quem conclui é a loja, ao registrar o recebimento
    podeConcluir: !sonda.error && !p.recebimento_pendente,
  };
}

const loja = { lat: -23.5329, lng: -46.7493 };
const casa = { lat: -23.54, lng: -46.74 };
const demoBase = { numero: "c9778448", loja: "Lanches Demonstração", telefoneLoja: "1140000000", pontoLoja: loja, destino: casa, rota: null, itens: [{ quantidade: 1, nome: "Duplo Bacon" }] };

/** `demo` é a entrega em rota; `demo-<estado>` mostra os outros estados (só na demonstração). */
export function demoAcompanhamento(token: string | null): Acompanhamento | null {
  if (!modoDemo || !token?.startsWith("demo")) return null;
  const ha = (m: number) => new Date(Date.now() - m * 60_000).toISOString();
  const d: Acompanhamento = { ...demoBase, estado: "rota", criadoEm: ha(35), previsao: new Date(Date.now() + 12 * 60_000).toISOString(), saiuEm: ha(8), concluidoEm: null, responsavel: "Marcos", entregador: { lat: -23.5362, lng: -46.7446, atualizado_em: ha(0.2) }, rastreioOficial: null };
  const fim = { pontoLoja: null, destino: null, entregador: null, previsao: null };
  const casos: Record<string, Partial<Acompanhamento>> = {
    demo: {},
    "demo-preparo": { estado: "preparando", saiuEm: null, entregador: null },
    "demo-entregue": { ...fim, estado: "entregue", concluidoEm: ha(2) },
    "demo-cancelado": { ...fim, estado: "cancelado" },
    "demo-sem-gps": { entregador: null },
    "demo-sem-sinal": { entregador: { lat: -23.5362, lng: -46.7446, atualizado_em: ha(6) } },
    "demo-sem-mapa": { pontoLoja: null, destino: null, entregador: null },
    "demo-atrasado": { previsao: ha(20) },
    "demo-oficial": { entregador: null, rastreioOficial: "https://example.com/rastreio" },
  };
  return casos[token] ? { ...d, ...casos[token] } : null;
}

export function demoEntregador(): DadosEntregador | null {
  if (!modoDemo) return null;
  return { ...demoBase, cliente: "Renata", endereco: "Av. das Flores, 120 - Apto 31 - Centro, São Paulo/SP - CEP 05322-000", referencia: "Portão azul", cobrar: null, podeConcluir: true };
}
