// Shipping do iFood, pedido feito FORA da plataforma (Sob Demanda). Parte pura: monta e valida o corpo, lê a cotação,
// traduz erros e classifica os eventos. Formatos conforme a documentação pública (docs/plano-shipping-ifood.md);
// o que não foi visto com resposta real está marcado "a confirmar".
import { ErroIfood } from "./config";
import { traduzirErroIfood, type ErroTraduzido } from "./erros-catalogo";

export interface TelefoneIfood {
  countryCode: string;
  areaCode: string;
  number: string;
  type: "CUSTOMER" | "STORE";
}

/** "(11) 99999-9999", "+55 11 99999-9999", "11999999999": DDD + 8 ou 9 dígitos. Outro formato = null. */
export function telefoneParaIfood(bruto: string | null | undefined, tipo: "CUSTOMER" | "STORE" = "CUSTOMER"): TelefoneIfood | null {
  let d = (bruto ?? "").replace(/\D/g, "");
  if ((d.length === 12 || d.length === 13) && d.startsWith("55")) d = d.slice(2);
  if (d.length !== 10 && d.length !== 11) return null;
  const areaCode = d.slice(0, 2);
  if (areaCode.startsWith("0")) return null;
  return { countryCode: "55", areaCode, number: d.slice(2), type: tipo };
}

export interface ItemParaIfood {
  id: string;
  nome: string;
  quantidade: number;
  /** preço unitário já com complementos e promoção, como foi cobrado */
  precoUnitario: number;
}

export interface EnderecoParaIfood {
  cep: string;
  logradouro: string;
  numero: string;
  complemento?: string | null;
  referencia?: string | null;
  bairro?: string | null;
  cidade: string;
  uf: string;
  lat: number;
  lng: number;
}

export interface EntradaPedidoExterno {
  nome: string;
  celular: string | null;
  endereco: EnderecoParaIfood;
  itens: ItemParaIfood[];
  /** taxa de entrega que o cliente pagou à loja */
  taxaEntrega: number;
  quoteId: string;
  /** segundos até o entregador ser chamado (0 = já) */
  preparoSegundos: number;
  /** código curto do pedido (até 4 caracteres) */
  codigoCurto?: string | null;
}

export interface CorpoPedidoExterno {
  customer: { name: string; phone: TelefoneIfood };
  delivery: {
    merchantFee: number;
    quoteId: string;
    preparationTime?: number;
    deliveryAddress: {
      postalCode: string;
      streetNumber: string;
      streetName: string;
      complement?: string;
      reference?: string;
      neighborhood: string;
      city: string;
      state: string;
      country: "BR";
      coordinates: { latitude: number; longitude: number };
    };
  };
  items: { id: string; name: string; quantity: number; unitPrice: number; price: number; optionsPrice: number; totalPrice: number }[];
  displayId?: string;
}

const corta = (s: string | null | undefined, n: number) => (s ?? "").trim().slice(0, n);
const centavos = (v: number) => Math.round(v * 100) / 100;

/** Monta o corpo do `POST /shipping/v1.0/merchants/{m}/orders`. Pedido PAGO ONLINE: não vai `payments` (o iFood não cobra o cliente).
 * Erro de dado do cliente/loja vira Error com mensagem em português (o lojista corrige). */
export function montarPedidoExterno(e: EntradaPedidoExterno): CorpoPedidoExterno {
  const telefone = telefoneParaIfood(e.celular);
  if (!telefone) throw new Error("O telefone do cliente não é válido para o iFood (precisa de DDD e 8 ou 9 dígitos).");
  const cep = e.endereco.cep.replace(/\D/g, "");
  if (cep.length !== 8) throw new Error("O CEP do endereço de entrega é inválido.");
  if (!Number.isFinite(e.endereco.lat) || !Number.isFinite(e.endereco.lng)) throw new Error("O endereço não tem localização (latitude/longitude).");
  if (!e.endereco.logradouro.trim() || !e.endereco.numero.trim() || !e.endereco.cidade.trim() || !e.endereco.bairro?.trim()) {
    throw new Error("O endereço de entrega está incompleto (rua, número, bairro e cidade).");
  }
  if (!e.itens.length) throw new Error("O pedido não tem itens.");

  const delivery: CorpoPedidoExterno["delivery"] = {
    merchantFee: centavos(e.taxaEntrega),
    quoteId: e.quoteId,
    deliveryAddress: {
      postalCode: cep,
      streetNumber: corta(e.endereco.numero, 10),
      streetName: corta(e.endereco.logradouro, 50),
      neighborhood: corta(e.endereco.bairro, 50),
      city: corta(e.endereco.cidade, 50),
      state: e.endereco.uf.trim().toUpperCase().slice(0, 2),
      country: "BR",
      coordinates: { latitude: e.endereco.lat, longitude: e.endereco.lng },
    },
  };
  if (e.endereco.complemento?.trim()) delivery.deliveryAddress.complement = corta(e.endereco.complemento, 50);
  if (e.endereco.referencia?.trim()) delivery.deliveryAddress.reference = corta(e.endereco.referencia, 70);
  if (e.preparoSegundos > 0) delivery.preparationTime = Math.round(e.preparoSegundos);

  const corpo: CorpoPedidoExterno = {
    customer: { name: corta(e.nome, 50) || "Cliente", phone: telefone },
    delivery,
    items: e.itens.map((i) => {
      const preco = centavos(i.quantidade * i.precoUnitario);
      return { id: i.id, name: corta(i.nome, 50), quantity: i.quantidade, unitPrice: centavos(i.precoUnitario), price: preco, optionsPrice: 0, totalPrice: preco };
    }),
  };
  const codigo = corta(e.codigoCurto, 4);
  if (codigo) corpo.displayId = codigo;
  return corpo;
}

export interface CotacaoResumida {
  quoteId: string;
  /** valor líquido que o lojista paga ao iFood pela entrega (R$) */
  valorFrete: number;
  distanciaKm: number;
  prazoMinMin: number;
  prazoMaxMin: number;
  expiraEm: string | null;
  /** tempo de preparo sugerido pelo iFood, em segundos */
  preparoSugeridoSeg: number | null;
}

const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

/** Lê a resposta de `deliveryAvailabilities`. Formato inesperado = null (a tela avisa, nunca inventa valor). */
export function resumirCotacao(bruto: unknown): CotacaoResumida | null {
  if (!bruto || typeof bruto !== "object") return null;
  const r = bruto as { id?: unknown; expirationAt?: unknown; distance?: unknown; preparationTime?: unknown; quote?: { netValue?: unknown; grossValue?: unknown; discount?: unknown; raise?: unknown }; deliveryTime?: { min?: unknown; max?: unknown } };
  if (typeof r.id !== "string" || !r.id) return null;
  const liquido = num(r.quote?.netValue) ?? (num(r.quote?.grossValue) !== null ? (num(r.quote?.grossValue) as number) - (num(r.quote?.discount) ?? 0) + (num(r.quote?.raise) ?? 0) : null);
  const distancia = num(r.distance);
  const min = num(r.deliveryTime?.min);
  const max = num(r.deliveryTime?.max);
  if (liquido === null || distancia === null || min === null || max === null) return null;
  return {
    quoteId: r.id,
    valorFrete: centavos(liquido),
    distanciaKm: Math.round(distancia / 100) / 10,
    prazoMinMin: Math.round(min / 60),
    prazoMaxMin: Math.round(max / 60),
    expiraEm: typeof r.expirationAt === "string" ? r.expirationAt : null,
    preparoSugeridoSeg: num(r.preparationTime),
  };
}

const ERROS_SHIPPING: Record<string, string> = {
  BadRequestMerchant: "A loja está indisponível no iFood. Confira o status da loja no Portal do Parceiro.",
  BadRequestCustomer: "O iFood recusou os dados do cliente (nome ou telefone). Confira o cadastro do pedido.",
  DeliveryDistanceTooHigh: "O endereço está longe demais para a entrega do iFood (cerca de 10 km no máximo).",
  OffOpeningHours: "A entrega do iFood está fora do horário de operação. Tente no horário comercial.",
  OriginNotFound: "A loja não está cadastrada em uma área de entrega do iFood. Fale com o iFood.",
  ServiceAreaMismatch: "O endereço está fora da área de entrega do iFood.",
  HighDemand: "Os entregadores do iFood estão sobrecarregados agora. Tente de novo em alguns minutos.",
  MerchantStatusAvailability: "A conta da loja no iFood tem pendências. Fale com o suporte do iFood.",
  MerchantEasyDeliveryDisabled: "O serviço de entrega do iFood não está ativado para esta loja. Contrate em Portal do Parceiro > Serviços.",
  InvalidPaymentMethods: "A forma de pagamento não é aceita pela entrega do iFood.",
  PaymentMethodNotFound: "A forma de pagamento não é aceita pela entrega do iFood.",
  PaymentTotalInvalid: "O valor do pagamento não confere com o total do pedido.",
  NRELimitExceeded: "A loja atingiu o limite de entregadores ao mesmo tempo. Aguarde alguma entrega terminar.",
  UnavailableFleet: "Não há entregadores disponíveis agora. Tente de novo mais tarde.",
  OrderNotFound: "O iFood não encontrou o pedido de entrega (vale por 8 horas).",
  ChangeAddressOperationConflict: "Já existe uma mudança de endereço pendente neste pedido.",
  ChangeAddressOperationNotStarted: "Não há mudança de endereço pendente para responder.",
  MaxDistanceHigherThanAllowed: "O novo endereço fica a mais de 500 m do original.",
  RegionMismatch: "O novo endereço fica em outra região de entrega.",
};

/** Erro do Shipping em mensagem clara. `null` = não veio do iFood (a rota trata como erro nosso). */
export function traduzirErroShipping(e: unknown, oQue: string): ErroTraduzido | null {
  if (e instanceof ErroIfood && e.statusOrigem !== undefined) {
    const codigo = e.detalhe?.code;
    if (codigo && ERROS_SHIPPING[codigo]) return { status: e.statusOrigem >= 500 ? 502 : 422, mensagem: ERROS_SHIPPING[codigo] };
  }
  return traduzirErroIfood(e, oQue);
}

export type EventoEntrega =
  | { tipo: "motorista_atribuido" }
  | { tipo: "codigo_entrega"; codigo: string | null }
  | { tipo: "em_transito" }
  | { tipo: "concluida" }
  | { tipo: "cancelada" }
  | { tipo: "cancelamento_pedido" }
  | { tipo: "cancelamento_confirmado" }
  | { tipo: "cancelamento_falhou" }
  | { tipo: "endereco"; etapa: "pedido" | "aceito" | "negado" | "confirmado"; novo?: EnderecoNovo | null };

/** Campos do endereço do pedido que o iFood manda na mudança (o CEP não vem: o do pedido é mantido). */
export interface EnderecoNovo {
  logradouro: string;
  numero: string;
  complemento: string | null;
  referencia: string | null;
  bairro: string | null;
  cidade: string;
  uf: string;
  lat?: number;
  lng?: number;
}

/** Endereço de `metadata.address`. Sem rua, número, cidade ou UF = null (não sobrescreve o que já temos). */
export function enderecoDoEvento(metadata: Record<string, unknown> | undefined): EnderecoNovo | null {
  const a = metadata?.address as Record<string, unknown> | undefined;
  const texto = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);
  const logradouro = texto(a?.streetName);
  const numero = texto(a?.streetNumber);
  const cidade = texto(a?.city);
  const uf = texto(a?.state);
  if (!logradouro || !numero || !cidade || !uf) return null;
  const c = a?.coordinates as { latitude?: unknown; longitude?: unknown } | undefined;
  const coords = typeof c?.latitude === "number" && typeof c?.longitude === "number" ? { lat: c.latitude, lng: c.longitude } : {};
  return { logradouro, numero, complemento: texto(a?.complement), referencia: texto(a?.reference), bairro: texto(a?.neighborhood), cidade, uf, ...coords };
}

/** Códigos dos eventos de entrega pelo NOME que a documentação dá (`fullCode`, ou `code` se vier por extenso).
 * A forma curta (3 letras) deles não está documentada: a confirmar com um evento real; sem casar = null (só registra). */
export function classificarEventoEntrega(evento: { code?: string; fullCode?: string; metadata?: Record<string, unknown> }): EventoEntrega | null {
  const nome = (evento.fullCode || evento.code || "").toUpperCase();
  switch (nome) {
    case "ASSIGN_DRIVER":
      return { tipo: "motorista_atribuido" };
    case "DELIVERY_DROP_CODE_REQUESTED": {
      const c = evento.metadata?.CODE;
      return { tipo: "codigo_entrega", codigo: typeof c === "string" || typeof c === "number" ? String(c) : null };
    }
    case "DELIVERY_IN_TRANSIT":
      return { tipo: "em_transito" };
    case "DELIVERY_CONCLUDED":
      return { tipo: "concluida" };
    case "DELIVERY_CANCELLED":
      return { tipo: "cancelada" };
    case "CANCELLATION_REQUESTED":
      return { tipo: "cancelamento_pedido" };
    case "CANCELLED":
      return { tipo: "cancelamento_confirmado" };
    case "CANCELLATION_REQUEST_FAILED":
      return { tipo: "cancelamento_falhou" };
    case "DELIVERY_ADDRESS_CHANGE_REQUESTED":
      return { tipo: "endereco", etapa: "pedido" };
    case "DELIVERY_ADDRESS_CHANGE_ACCEPTED":
      return { tipo: "endereco", etapa: "aceito", novo: enderecoDoEvento(evento.metadata) };
    case "DELIVERY_ADDRESS_CHANGE_DENIED":
      return { tipo: "endereco", etapa: "negado" };
    case "DELIVERY_ADDRESS_CHANGE_USER_CONFIRMED":
      return { tipo: "endereco", etapa: "confirmado" };
    default:
      return null;
  }
}
