import type { OpcaoItem, OrigemDados } from "@/lib/types";

// Converte o JSON de pedido do iFood (GET /order/v1.0/orders/{id}) nos
// argumentos de ifood_registrar_pedido. Função pura e tolerante: campo
// ausente vira valor neutro em vez de derrubar o polling. ⚠️ Formato conferido
// só por documentação/busca — validar contra um pedido de teste real.

type Json = Record<string, unknown>;

const obj = (v: unknown): Json => (v && typeof v === "object" && !Array.isArray(v) ? (v as Json) : {});
const arr = (v: unknown): Json[] => (Array.isArray(v) ? v.map(obj) : []);
const txt = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);
const num = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) ? v : Number(v) || 0);

export interface ItemRegistro {
  nome: string;
  quantidade: number;
  preco_unitario: number;
  observacoes: string | null;
  opcoes: OpcaoItem[];
  /** id do item no iFood: só serve pra baixa de estoque quando bate com produtos.ifood_item_id */
  item_id: string | null;
}

export interface PedidoRegistro {
  origem_pedido_id: string;
  codigo: string | null;
  valor_total: number;
  nome: string;
  celular: string | null;
  dados: OrigemDados;
  itens: ItemRegistro[];
  criado_em: string | null;
}

const metodoLabel: Record<string, string> = {
  CREDIT: "Crédito",
  DEBIT: "Débito",
  CASH: "Dinheiro",
  PIX: "Pix",
  MEAL_VOUCHER: "Vale-refeição",
  FOOD_VOUCHER: "Vale-alimentação",
  DIGITAL_WALLET: "Carteira digital",
  BANK_PAY: "Bank Pay",
};

function descreverPagamentos(pedido: Json): string | null {
  const pagamentos = obj(pedido.payments);
  const metodos = arr(pagamentos.methods);
  if (metodos.length === 0) return null;

  return metodos
    .map((m) => {
      const metodo = txt(m.method) ?? "";
      const nome = metodoLabel[metodo] ?? metodo ?? "Pagamento";
      // pedido pago no app vem com prepaid=true / type ONLINE; o resto é cobrado na entrega.
      const pago = m.prepaid === true || txt(m.type) === "ONLINE" || txt(m.type) === "PREPAID";
      const quando = pago ? "pago no iFood" : "cobrar na entrega";
      const bandeira = txt(obj(m.card).brand);
      const detalhe = bandeira ? ` ${bandeira}` : "";
      const troco = num(obj(m.cash).changeFor);
      const extra = metodo === "CASH" && troco > 0 ? ` (troco para R$ ${troco.toFixed(2).replace(".", ",")})` : "";
      return `${nome}${detalhe} — ${quando}${extra}`;
    })
    .join(" + ");
}

function formatarEndereco(delivery: Json): string | null {
  const e = obj(delivery.deliveryAddress);
  const formatado = txt(e.formattedAddress);
  const partes = [
    formatado,
    txt(e.complement),
    txt(e.neighborhood),
    txt(e.reference) ? `Ref.: ${txt(e.reference)}` : null,
  ].filter((p): p is string => !!p);
  return partes.length ? partes.join(" · ") : null;
}

/** O iFood mascara o telefone do cliente (0800...) e manda um "localizador": quem
 * liga precisa informá-lo pra ser transferido pro cliente. */
function telefoneDoCliente(phone: Json): string | null {
  const numero = txt(phone.number);
  const localizador = txt(phone.localizer);
  if (!numero) return null;
  return localizador ? `${numero} (ID ${localizador})` : numero;
}

/** Cupons/benefícios do pedido (`benefits`): valor total e quanto cada parte paga
 * (`sponsorshipValues`: IFOOD, MERCHANT ou outro patrocinador). */
function descreverCupom(pedido: Json): OrigemDados["cupom"] {
  const beneficios = arr(pedido.benefits);
  let valor = 0;
  let ifood = 0;
  let loja = 0;
  let outros = 0;
  for (const b of beneficios) {
    const v = num(b.value);
    valor += v;
    let rateado = 0;
    for (const s of arr(b.sponsorshipValues)) {
      const sv = num(s.value);
      rateado += sv;
      const quem = (txt(s.name) ?? "").toUpperCase();
      if (quem === "IFOOD") ifood += sv;
      else if (quem === "MERCHANT") loja += sv;
      else outros += sv;
    }
    if (rateado < v) outros += v - rateado;
  }
  if (valor <= 0) valor = num(obj(pedido.total).benefits);
  if (valor <= 0) return null;
  // sem rateio informado: não dá pra dizer quem paga, fica em "outros".
  if (ifood + loja + outros <= 0) outros = valor;
  const arredonda = (n: number) => Math.round(n * 100) / 100;
  return { valor: arredonda(valor), ifood: arredonda(ifood), loja: arredonda(loja), outros: arredonda(outros) };
}

export function mapearPedidoIfood(pedido: unknown): PedidoRegistro | null {
  const p = obj(pedido);
  const id = txt(p.id);
  if (!id) return null;

  const cliente = obj(p.customer);
  const total = obj(p.total);
  const delivery = obj(p.delivery);
  const tipoBruto = txt(p.orderType);
  const tipo: OrigemDados["tipo"] = tipoBruto === "DELIVERY" ? "entrega" : tipoBruto === "INDOOR" ? "local" : "retirada";

  const itens = arr(p.items).map<ItemRegistro>((item) => {
    const quantidade = Math.max(1, Math.round(num(item.quantity)) || 1);
    const totalItem = num(item.totalPrice);
    const unitario = totalItem > 0 ? totalItem / quantidade : num(item.unitPrice) + num(item.optionsPrice);
    return {
      nome: txt(item.name) ?? "Item",
      quantidade,
      preco_unitario: Math.round(unitario * 100) / 100,
      observacoes: txt(item.observations),
      item_id: txt(item.id),
      // complemento (2º nível) e, logo abaixo dele, as customizações (3º nível).
      opcoes: arr(item.options).flatMap((o) => [
        {
          ...(txt(o.id) ? { id_externo: txt(o.id)! } : {}),
          nome: txt(o.name) ?? "Opção",
          quantidade: Math.max(1, Math.round(num(o.quantity)) || 1),
          preco: num(o.price) || num(o.unitPrice),
        },
        ...arr(o.customizations).map((c) => ({
          ...(txt(c.id) ? { id_externo: txt(c.id)! } : {}),
          nome: `- ${txt(c.name) ?? "Customização"}`,
          quantidade: Math.max(1, Math.round(num(c.quantity)) || 1),
          preco: num(c.price) || num(c.unitPrice),
        })),
      ]),
    };
  });

  const observacoes = [txt(delivery.observations), txt(obj(p.takeout).observations), txt(p.extraInfo)].filter((o): o is string => !!o);
  const agendado =
    txt(p.orderTiming) === "SCHEDULED"
      ? (txt(obj(p.schedule).deliveryDateTimeStart) ?? txt(delivery.deliveryDateTime) ?? txt(obj(p.takeout).takeoutDateTime))
      : null;

  return {
    origem_pedido_id: id,
    codigo: txt(p.displayId),
    valor_total: num(total.orderAmount),
    nome: txt(cliente.name) ?? "Cliente iFood",
    celular: telefoneDoCliente(obj(cliente.phone)),
    criado_em: txt(p.createdAt),
    itens,
    dados: {
      tipo,
      // quem entrega (MERCHANT = a própria loja: o painel tem a etapa "Saiu para entrega" com dispatch)
      entregue_por: tipo === "entrega" ? txt(delivery.deliveredBy) : null,
      endereco: tipo === "entrega" ? formatarEndereco(delivery) : null,
      pagamento: descreverPagamentos(p),
      observacoes: observacoes.length ? observacoes.join(" | ") : null,
      agendado_para: agendado,
      cliente_externo_id: txt(cliente.id),
      taxa_entrega: num(total.deliveryFee) || null,
      taxa_servico: num(total.additionalFees) || null,
      cupom: descreverCupom(p),
      codigo_coleta: txt(delivery.pickupCode) ?? txt(p.pickupCode),
      documento: txt(cliente.documentNumber) ?? txt(cliente.taxPayerIdentificationNumber),
    },
  };
}
