import type { OrigemDados } from "@/lib/types";

// Converte o pedido da 99Food (webhook `orderNew` ou consulta de detalhe) no formato gravado
// em `pedidos`. Puro e tolerante: campo ausente vira valor neutro. Valores chegam em centavos.

type Json = Record<string, unknown>;

const obj = (v: unknown): Json => (v && typeof v === "object" && !Array.isArray(v) ? (v as Json) : {});
const arr = (v: unknown): Json[] => (Array.isArray(v) ? v.map(obj) : []);
const txt = (v: unknown): string | null => {
  if (typeof v === "number" && Number.isFinite(v)) return String(v);
  return typeof v === "string" && v.trim() ? v.trim() : null;
};
const num = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) ? v : Number(v) || 0);
const reais = (centavos: unknown): number => Math.round(num(centavos)) / 100;
const moeda = (valor: number) => `R$ ${valor.toFixed(2).replace(".", ",")}`;
const visivel = (v: unknown): string | null => {
  const t = txt(v);
  return t && !/privacy protection/i.test(t) ? t : null;
};

export interface Pedido99 {
  origem_pedido_id: string;
  codigo: string | null;
  valor_total: number;
  nome: string;
  celular: string | null;
  dados: OrigemDados;
  itens: {
    nome: string;
    quantidade: number;
    preco_unitario: number;
    observacoes: string | null;
    opcoes: { nome: string; quantidade: number; preco: number }[];
    produto_id: string | null;
  }[];
  criado_em: string | null;
}

function endereco(a: Json): string | null {
  // às vezes os campos estruturados vêm vazios e a rua só existe no endereço por extenso.
  const porExtenso = visivel(a.street_name) ? null : visivel(a.poi_address);
  if (porExtenso) {
    return [porExtenso, visivel(a.house_number), visivel(a.complement), visivel(a.reference) ? `Ref.: ${visivel(a.reference)}` : null].filter(Boolean).join(" · ");
  }
  const rua = [visivel(a.street_name), visivel(a.street_number) ?? visivel(a.house_number)].filter(Boolean).join(", ");
  const partes = [
    rua || null,
    visivel(a.complement),
    visivel(a.district),
    [visivel(a.city), visivel(a.state)].filter(Boolean).join(" - ") || null,
    visivel(a.postal_code) ?? visivel(a.postalCode),
    visivel(a.reference) ? `Ref.: ${visivel(a.reference)}` : null,
  ].filter((p): p is string => !!p);
  return partes.length ? partes.join(" · ") : null;
}

/** Página da 99 onde o entregador da loja confirma a entrega; só aceita endereço https da própria 99. */
function linkDa99(v: unknown): string | null {
  const t = txt(v);
  return t && /^https:\/\/([a-z0-9-]+\.)*99app\.com\//i.test(t) ? t : null;
}

function observacaoDoItem(v: unknown): string | null {
  if (Array.isArray(v)) {
    const partes = v.map((x) => txt(x) ?? ["remark", "content", "value", "text", "name"].map((k) => txt(obj(x)[k])).find(Boolean)).filter(Boolean);
    return partes.length ? partes.join(" | ") : null;
  }
  return txt(v);
}

function opcoes(lista: unknown, nivel = 0): Pedido99["itens"][number]["opcoes"] {
  return arr(lista).flatMap((s) => [
    { nome: `${"- ".repeat(nivel)}${txt(s.name) ?? "Opção"}`, quantidade: Math.max(1, Math.round(num(s.amount)) || 1), preco: reais(s.sku_price) },
    ...opcoes(s.sub_item_list, nivel + 1),
  ]);
}

function descreverPagamento(info: Json, entrega: number, aCobrar: number): string {
  const canal = num(info.pay_channel);
  // pago na entrega: dinheiro (153) ou maquininha (154, 262-264 ou pay_method 2).
  const naEntrega = num(info.pay_method) === 2 || canal === 153 || canal === 154 || (canal >= 262 && canal <= 264);
  // entrega feita pela 99: pra loja o pedido está sempre pago.
  if (entrega === 1 || !naEntrega) return "Pago online na 99Food";
  if (canal !== 153) return `Maquininha: cobrar ${moeda(aCobrar)} na entrega`;
  const troco = reais(info.change_for);
  return `Dinheiro: cobrar ${moeda(aCobrar)} na entrega${troco > 0 ? ` (troco para ${moeda(troco)})` : ""}`;
}

function cupom(info: Json): OrigemDados["cupom"] {
  let valor = 0;
  let loja = 0;
  let semPagador = false;
  // o resumo do pedido já inclui as promoções dos itens; sem ele, soma item a item.
  const resumo = arr(info.promotions);
  for (const p of resumo.length ? resumo : arr(info.order_items).map((i) => obj(i.promotion_detail))) {
    valor += num(p.promo_discount);
    loja += num(p.shop_subside_price);
  }
  if (valor <= 0) {
    // só o total do cupom: a 99 não diz quem pagou.
    valor = num(obj(obj(info.price).others_fees).coupon_discount);
    semPagador = true;
  }
  if (valor <= 0) return null;
  return { valor: reais(valor), ifood: 0, plataforma: semPagador ? 0 : reais(Math.max(0, valor - loja)), loja: reais(loja), outros: 0 };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** `data` = o campo `data` do webhook orderNew ou da resposta de detalhe. */
export function mapearPedido99(data: unknown): Pedido99 | null {
  const d = obj(data);
  const info = Object.keys(obj(d.order_info)).length ? obj(d.order_info) : d;
  const id = txt(info.order_id) ?? txt(d.order_id);
  if (!id || !/^\d+$/.test(id)) return null;

  const preco = obj(info.price);
  const taxas = obj(preco.others_fees);
  const a = obj(info.receive_address);
  const retirada = num(info.fulfillment_mode) === 1 || info.delivery_type === 0;
  const entregaTipo = retirada ? 0 : num(info.delivery_type);
  const aCobrar = reais(preco.customer_need_paying_money);
  const pago = reais(preco.real_pay_price);
  const itens = arr(info.order_items);
  const totalItens = itens.reduce((s, i) => s + num(i.total_price), 0);

  const first = visivel(a.first_name);
  const last = visivel(a.last_name);
  const nome = [first, last].filter(Boolean).join(" ") || visivel(a.name) || "Cliente 99Food";
  const uid = txt(a.uid);
  const indice = txt(info.order_index);
  const criado = num(info.create_time);

  // na entrega da 99 não vem o total pago: soma itens, entrega e taxas.
  const subtotal = num(preco.order_price) || totalItens;
  const calculado =
    subtotal - num(preco.items_discount) + num(preco.delivery_price) + // a entrega já vem líquida de desconto
    num(taxas.service_price || preco.service_price) + num(taxas.small_order_price) +
    num(taxas.meal_top_up_price || preco.meal_top_up_price) + num(taxas.total_tip_money); // o cupom já está em items_discount

  return {
    origem_pedido_id: id,
    codigo: indice,
    valor_total: aCobrar || pago || reais(Math.max(0, calculado)),
    nome,
    celular: entregaTipo === 1 ? null : visivel(a.virtual_phone_number),
    criado_em: criado > 0 ? new Date(criado * 1000).toISOString() : null,
    itens: itens.map((i) => {
      const quantidade = Math.max(1, Math.round(num(i.amount)) || 1);
      const appItemId = txt(i.app_item_id);
      return {
        nome: txt(i.name) ?? "Item",
        quantidade,
        preco_unitario: Math.round(num(i.total_price) / quantidade) / 100,
        observacoes: observacaoDoItem(i.remark),
        opcoes: opcoes(i.sub_item_list),
        produto_id: appItemId && UUID.test(appItemId) ? appItemId : null,
      };
    }),
    dados: {
      tipo: retirada ? "retirada" : "entrega",
      entregue_por: retirada ? null : entregaTipo === 2 ? "MERCHANT" : "99FOOD",
      endereco: retirada ? null : endereco(a),
      pagamento: descreverPagamento(info, entregaTipo, aCobrar),
      observacoes: txt(info.remark),
      agendado_para: null,
      cliente_externo_id: uid && uid !== "0" ? uid : null,
      taxa_entrega: reais(preco.delivery_price) || null,
      taxa_servico: reais(num(taxas.service_price) || num(preco.service_price)) || null,
      taxa_pedido_minimo: reais(num(taxas.small_order_price) + num(taxas.meal_top_up_price || preco.meal_top_up_price)) || null,
      gorjeta: reais(taxas.total_tip_money) || null,
      cupom: cupom(info),
      pedido_externo: id,
      talheres: typeof info.need_cutlery === "boolean" ? info.need_cutlery : null,
      // um código por tipo de pedido; na entrega da 99 nenhum aparece pra loja.
      localizador: entregaTipo === 2 ? txt(a.locator) : null,
      link_confirmacao: entregaTipo === 2 ? linkDa99(a.handover_page_url) : null,
      codigo_retirada: retirada ? txt(info.takeaway_code) : null,
      // o CPF vem como número e perde os zeros à esquerda.
      documento: num(a.cpf) > 0 ? String(a.cpf).padStart(11, "0") : txt(a.cpf),
    },
  };
}

const CANCELADO_POR: [number, number, string][] = [
  [901, 920, "CONSUMER"],
  [921, 940, "RESTAURANT"],
  [941, 960, "COURIER"],
  [961, 999, "99FOOD"],
];

/** Quem cancelou, pelo código de status do pedido na 99Food. */
export function quemCancelou(data: unknown): string | null {
  const d = obj(data);
  const s = num((Object.keys(obj(d.order_info)).length ? obj(d.order_info) : d).status);
  // cancelamentos automáticos por tempo esgotado.
  if ([902, 903, 922, 942, 943].includes(s)) return "AUTO";
  return CANCELADO_POR.find(([de, ate]) => s >= de && s <= ate)?.[2] ?? null;
}
