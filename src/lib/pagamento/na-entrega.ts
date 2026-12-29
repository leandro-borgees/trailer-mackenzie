// Puro: formas recebidas pela própria loja na entrega ou na retirada. Os ids são os mesmos do banco (2027-01-10).
export const FORMAS_NA_ENTREGA = [
  { id: "dinheiro", titulo: "Dinheiro", sub: "com troco, se precisar", rotulo: "Dinheiro" },
  { id: "pix_entrega", titulo: "Pix", sub: "na hora da entrega/retirada", rotulo: "Pix na entrega" },
  { id: "debito_entrega", titulo: "Débito", sub: "na maquininha", rotulo: "Débito na entrega" },
  { id: "credito_entrega", titulo: "Crédito", sub: "na maquininha", rotulo: "Crédito na entrega" },
  { id: "vr_alelo", titulo: "VR Alelo", sub: "refeição", rotulo: "VR Alelo" },
  { id: "va_alelo", titulo: "VA Alelo", sub: "alimentação", rotulo: "VA Alelo" },
  { id: "vr_pluxee", titulo: "VR Pluxee", sub: "refeição", rotulo: "VR Pluxee" },
  { id: "va_pluxee", titulo: "VA Pluxee", sub: "alimentação", rotulo: "VA Pluxee" },
  { id: "ticket", titulo: "Ticket", sub: "vale", rotulo: "Ticket" },
] as const;

export type FormaNaEntrega = (typeof FORMAS_NA_ENTREGA)[number]["id"];

export const ehFormaNaEntrega = (v: unknown): v is FormaNaEntrega => FORMAS_NA_ENTREGA.some((f) => f.id === v);

export const ROTULO_NA_ENTREGA = Object.fromEntries(FORMAS_NA_ENTREGA.map((f) => [f.id, f.rotulo])) as Record<FormaNaEntrega, string>;

export interface ConfigNaEntrega {
  formas: FormaNaEntrega[];
  /** true: o pedido espera a loja aceitar antes de ir para a cozinha */
  aceite: boolean;
  valorMax: number | null;
  /** % de desconto por forma (ex.: Pix na entrega 2%), ausente/0 = sem desconto */
  descontos: Partial<Record<FormaNaEntrega, number>>;
}

export const SEM_NA_ENTREGA: ConfigNaEntrega = { formas: [], aceite: true, valorMax: null, descontos: {} };

/** Total já com o desconto da forma escolhida (0 se a forma não tem desconto configurado). */
export function totalComDescontoNaEntrega(total: number, forma: FormaNaEntrega | null, descontos: Partial<Record<FormaNaEntrega, number>>): number {
  const pct = forma ? (descontos[forma] ?? 0) : 0;
  if (!(pct > 0) || pct > 100) return total;
  return Math.round(total * (1 - pct / 100) * 100) / 100;
}

/** "COBRAR R$ 50,00 · Dinheiro · troco para R$ 100,00 (levar R$ 50,00)" no painel, na comanda e no link do entregador. */
export function textoCobrar(total: number, forma: string | null | undefined, trocoPara: number | string | null | undefined, dinheiro: (v: number) => string): string {
  const rotulo = forma && ehFormaNaEntrega(forma) ? ` · ${ROTULO_NA_ENTREGA[forma]}` : "";
  const troco = Number(trocoPara ?? 0);
  return `COBRAR ${dinheiro(total)}${rotulo}${troco > total ? ` · troco para ${dinheiro(troco)} (levar ${dinheiro(Math.round((troco - total) * 100) / 100)})` : ""}`;
}

/** Erros de `pedido_confirmar_na_entrega` em frase de cliente; o que não for código passa como veio. */
export function mensagemNaEntrega(erro: string): string {
  const frases: Record<string, string> = {
    forma_indisponivel: "A loja não aceita mais essa forma de pagamento. Escolha outra.",
    valor_acima: "Este pedido passa do valor máximo para pagar na entrega. Pague agora pelo TeiFood.",
    troco_menor: "O valor do troco precisa ser maior que o total do pedido.",
    sem_celular: "Informe um celular válido no seu perfil.",
    pedido_em_aberto: "Você já tem um pedido a pagar em aberto nesta loja. Espere ele ser entregue ou pague este pelo TeiFood.",
    pedido_invalido: "Não deu pra confirmar este pedido. Tente de novo.",
  };
  return frases[erro] ?? erro;
}
