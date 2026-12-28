// Planos e textos do site de vendas do TeiFood (/mesaviva). Desenhado no Lovable
// ("Restaurant Hub", site/ data), portado em 2026-10-01.
// TODO(dono): PREÇOS ILUSTRATIVOS — substituir pelos valores comerciais reais antes de
// divulgar. Nenhum valor daqui é cobrado de ninguém: o checkout de assinatura ainda não existe.

export type PeriodId = "mensal" | "semestral" | "anual";
export type PlanId = "inicio" | "balcao" | "completo" | "turbo";

export const periodos: { id: PeriodId; label: string; months: number; discount: number; badge?: string }[] = [
  { id: "mensal", label: "Mensal", months: 1, discount: 0 },
  { id: "semestral", label: "Semestral", months: 6, discount: 0.15, badge: "-15%" },
  { id: "anual", label: "Anual", months: 12, discount: 0.24, badge: "-24%" },
];

export interface Plano {
  id: PlanId;
  name: string;
  tagline: string;
  /** valor mensal ilustrativo, em reais */
  monthly: number;
  ordersLabel: string;
  featured?: boolean;
  highlights: string[];
}

export const planos: Plano[] = [
  {
    id: "inicio",
    name: "Início",
    tagline: "Para quem está começando a vender pelo link.",
    monthly: 79,
    ordersLabel: "até 300 pedidos digitais/mês",
    highlights: ["Cardápio próprio com link e QR", "Integração com iFood", "Pix e cartão na sua conta", "Suporte por e-mail"],
  },
  {
    id: "balcao",
    name: "Balcão",
    tagline: "Para a operação que já tem movimento todo dia.",
    monthly: 129,
    ordersLabel: "até 1.000 pedidos digitais/mês",
    highlights: ["Tudo do Início", "Comanda de 80 mm", "Promoções e complementos", "Suporte por chat"],
  },
  {
    id: "completo",
    name: "Completo",
    tagline: "Para quem quer o balcão organizado e números na mão.",
    monthly: 199,
    ordersLabel: "até 3.000 pedidos digitais/mês",
    featured: true,
    highlights: ["Tudo do Balcão", "Modo Balcão para tablet", "Relatórios completos", "Suporte prioritário"],
  },
  {
    id: "turbo",
    name: "Turbo",
    tagline: "Para casas de alto volume e horário de pico cheio.",
    monthly: 299,
    ordersLabel: "pedidos digitais ilimitados",
    highlights: ["Tudo do Completo", "Pedidos ilimitados", "Ajuda na implantação", "Suporte prioritário com telefone"],
  },
];

export const precoDoPlano = (plano: Plano, periodo: PeriodId) => {
  const p = periodos.find((x) => x.id === periodo)!;
  const perMonth = plano.monthly * (1 - p.discount);
  return { perMonth, total: perMonth * p.months, months: p.months, discount: p.discount };
};

export const brl = (v: number) =>
  v.toLocaleString("pt-BR", { style: "currency", currency: "BRL", minimumFractionDigits: v % 1 ? 2 : 0, maximumFractionDigits: 2 });

export const PLANO_PADRAO: PlanId = "completo";
export const PERIODO_PADRAO: PeriodId = "anual";
export const isPlanId = (v: unknown): v is PlanId => planos.some((p) => p.id === v);
export const isPeriodId = (v: unknown): v is PeriodId => periodos.some((p) => p.id === v);

export interface EscolhaAssinatura {
  plano: PlanId;
  periodo: PeriodId;
}
export const lerEscolha = (s: { plano?: string; periodo?: string }): EscolhaAssinatura => ({
  plano: isPlanId(s.plano) ? s.plano : PLANO_PADRAO,
  periodo: isPeriodId(s.periodo) ? s.periodo : PERIODO_PADRAO,
});
export const queryEscolha = (e: EscolhaAssinatura) => `plano=${e.plano}&periodo=${e.periodo}`;

// Comparação: true = incluso, false = não incluso, string = valor
export const comparacao: { group: string; rows: { label: string; values: Record<PlanId, boolean | string> }[] }[] = [
  {
    group: "Pedidos",
    rows: [
      { label: "Pedidos digitais por mês", values: { inicio: "300", balcao: "1.000", completo: "3.000", turbo: "Ilimitado" } },
      { label: "Integração com iFood", values: { inicio: true, balcao: true, completo: true, turbo: true } },
      { label: "Fila única com alerta sonoro", values: { inicio: true, balcao: true, completo: true, turbo: true } },
      { label: "Cronômetro de preparo", values: { inicio: true, balcao: true, completo: true, turbo: true } },
      { label: "Comanda de 80 mm", values: { inicio: false, balcao: true, completo: true, turbo: true } },
      { label: "Modo Balcão para tablet", values: { inicio: false, balcao: false, completo: true, turbo: true } },
    ],
  },
  {
    group: "Vendas",
    rows: [
      { label: "Cardápio próprio com link e QR", values: { inicio: true, balcao: true, completo: true, turbo: true } },
      { label: "Pix e cartão na sua conta", values: { inicio: true, balcao: true, completo: true, turbo: true } },
      { label: "Retirada e entrega por km", values: { inicio: true, balcao: true, completo: true, turbo: true } },
      { label: "Promoções e complementos", values: { inicio: false, balcao: true, completo: true, turbo: true } },
    ],
  },
  {
    group: "Gestão",
    rows: [
      { label: "Clientes unificados (TeiFood + iFood)", values: { inicio: true, balcao: true, completo: true, turbo: true } },
      { label: "Relatórios", values: { inicio: "Básicos", balcao: "Básicos", completo: "Completos", turbo: "Completos" } },
      { label: "Suporte", values: { inicio: "E-mail", balcao: "Chat", completo: "Prioritário", turbo: "Prioritário + telefone" } },
    ],
  },
];

/** PROVISÓRIO: o dono ainda vai definir o preço dos planos. Trocar só aqui. */
export const MENSALIDADE = "R$ 1";

export const faq: [string, string][] = [
  // TODO(dono): confirmar esta promessa comercial sobre comissão antes de divulgar o site.
  [
    "A TeiFood cobra comissão por pedido?",
    "A TeiFood não fica com percentual dos pedidos do seu cardápio próprio. Nos pedidos que vêm do iFood, o iFood continua cobrando a taxa dele normalmente.",
  ],
  ["Quanto custa?", `Os planos começam em ${MENSALIDADE} por mês. Quando o cliente paga online no seu cardápio, são R$ 0,85 por pedido, mais a taxa do Mercado Pago.`],
  ["Como os pedidos do iFood chegam?", "A gente conecta sua loja do iFood junto com você. Depois eles aparecem sozinhos na mesma fila."],
  ["E a 99Food e o WhatsApp?", "Os pedidos dos dois entram na mesma fila, junto com os do iFood e os do seu cardápio."],
  ["Os canais já vêm ligados?", "Cada canal é ativado na sua loja, junto com você: iFood, 99Food, WhatsApp e o cardápio digital. Você usa os que fizerem sentido."],
  ["Como eu começo?", "Chame no WhatsApp. A gente te manda o link, você cria a conta e segue os vídeos, com suporte no WhatsApp quando precisar."],
  ["Onde cai o dinheiro do Pix e do cartão?", "Direto na sua conta do Mercado Pago. A TeiFood não segura o seu dinheiro."],
  ["Posso aceitar vale-refeição?", "Sim, na entrega ou na retirada, na sua própria maquininha: Alelo, Pluxee, Ticket e VR."],
  ["Que aparelho eu preciso?", "Celular, tablet ou computador com internet. Não precisa instalar nada para usar."],
  ["Funciona com impressora?", "Sim, com impressora térmica de cozinha, de 80 mm."],
  ["Dá para fazer entrega?", "Sim, com o seu motoboy, cobrando a taxa pela distância."],
];

/** FAQ com a taxa fixa por venda quando ela está ligada (env lida no servidor). */
export function faqComTaxa(centavos: number): [string, string][] {
  if (centavos <= 0) return faq;
  const valor = (centavos / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  return faq.map(([pergunta, resposta]) =>
    pergunta === "A TeiFood cobra comissão por pedido?"
      ? [pergunta, `Não cobramos percentual. Há uma taxa fixa de ${valor} por venda paga online no seu cardápio próprio (Pix ou cartão), retida no próprio pagamento. A taxa do meio de pagamento é à parte. Nos pedidos do iFood, o iFood continua cobrando a taxa dele normalmente.`]
      : [pergunta, resposta],
  );
}

export const tiposDeNegocio = ["Food truck", "Lanchonete", "Hamburgueria", "Pizzaria", "Restaurante", "Açaí e sorveteria", "Outro"];
