import { ROTULO_NA_ENTREGA } from "@/lib/pagamento/na-entrega";
import { nomeOrigem } from "@/lib/integracoes/origens";
// Agregações da página Relatórios (puras: sem acesso a banco, testáveis com node).
// Horários sempre no fuso de São Paulo, como o resto do painel (src/lib/fuso.ts).

export interface PedidoRelatorio {
  id: string;
  valor_total: number;
  criado_em: string;
  // "importado" = histórico de pedidos trazido de outro sistema (Gestão > Clientes > Importação):
  // entra em Relatórios/Margem/Resultado/Fichas, mas NUNCA em Caixa nem em Finanças > Resumo por
  // canal/Conciliação (não houve pagamento de verdade, não dá pra reconciliar com gateway nenhum).
  origem: "proprio" | "ifood" | "99food" | "keeta" | "balcao" | "importado";
  pagamento_metodo: "pix" | "debito" | "credito" | "dinheiro" | "fiado" | "misto" | import("@/lib/pagamento/na-entrega").FormaNaEntrega | null;
  /** só em pedido importado: forma de pagamento como veio no CSV (texto livre, fora do enum acima) */
  metodoLivre?: string | null;
  cliente_id: string | null;
  integracao_id?: string | null;
  tipo_entrega?: string | null;
  /** taxa de entrega já somada em valor_total (0 em retirada e iFood) */
  taxa_entrega?: number;
  cupom_desconto?: number;
  bairro?: string | null;
  /** taxa do gateway + comissão; null = ainda não informada */
  taxa?: number | null;
  custo_entrega?: number;
  itens: { id?: string; opcoes?: string[]; custo?: number; nome: string; quantidade: number; preco: number; preco_original?: number; produto_id?: string | null; tamanho?: string | null }[];
}

export interface Relatorio {
  pedidos: number;
  faturamento: number;
  ticketMedio: number;
  itensVendidos: number;
  /** parte do faturamento que é taxa de entrega, e quantos pedidos foram entrega */
  taxasEntrega: number;
  pedidosEntrega: number;
  /** desconto de promoções (preço original - cobrado), só de itens que gravaram o preço original */
  descontoDado: number;
  clientesDistintos: number;
  clientesRecorrentes: number; // pediu mais de uma vez no período
  maisVendidos: { nome: string; quantidade: number; receita: number }[];
  /** todos os produtos vendidos (por quantidade), pra ordenar/exportar na tela */
  produtos: { nome: string; quantidade: number; receita: number }[];
  porDiaSemana: { dia: string; pedidos: number; receita: number }[];
  porHora: { hora: number; pedidos: number }[];
  porOrigem: { origem: string; pedidos: number; receita: number }[];
  porMetodo: { metodo: string; pedidos: number; receita: number }[];
}

const DIAS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
const METODOS: Record<string, string> = { ...ROTULO_NA_ENTREGA, pix: "Pix", debito: "Débito", credito: "Crédito", dinheiro: "Dinheiro", fiado: "Fiado", misto: "Dividido" };

const fmt = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/Sao_Paulo",
  weekday: "short",
  hour: "2-digit",
  hourCycle: "h23",
});

function diaEHoraSP(iso: string): { dia: number; hora: number } {
  const partes = fmt.formatToParts(new Date(iso));
  const v = (t: string) => partes.find((p) => p.type === t)!.value;
  return { dia: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(v("weekday")), hora: Number(v("hour")) };
}

const arred = (n: number) => Math.round(n * 100) / 100;

export function montarRelatorio(pedidos: PedidoRelatorio[]): Relatorio {
  const faturamento = pedidos.reduce((s, p) => s + p.valor_total, 0);
  let itensVendidos = 0;
  let taxasEntrega = 0;
  let pedidosEntrega = 0;
  let descontoDado = 0;

  const produtos = new Map<string, { quantidade: number; receita: number }>();
  const dias = DIAS.map((dia) => ({ dia, pedidos: 0, receita: 0 }));
  const horas = new Map<number, number>();
  const origens = new Map<string, { pedidos: number; receita: number }>();
  const metodos = new Map<string, { pedidos: number; receita: number }>();
  const porCliente = new Map<string, number>();

  for (const p of pedidos) {
    const { dia, hora } = diaEHoraSP(p.criado_em);
    dias[dia].pedidos += 1;
    dias[dia].receita += p.valor_total;
    if ((p.taxa_entrega ?? 0) > 0) {
      taxasEntrega += p.taxa_entrega!;
      pedidosEntrega += 1;
    }
    descontoDado += p.cupom_desconto ?? 0;
    horas.set(hora, (horas.get(hora) ?? 0) + 1);

    const origem = p.origem ? nomeOrigem(p.origem) : nomeOrigem("proprio");
    const o = origens.get(origem) ?? { pedidos: 0, receita: 0 };
    origens.set(origem, { pedidos: o.pedidos + 1, receita: o.receita + p.valor_total });

    // iFood não informa o método por aqui: agrupa à parte em vez de chutar. Importado traz a forma
    // como texto livre do CSV (ou nenhuma).
    const metodo =
      p.origem === "ifood"
        ? "iFood (repasse direto)"
        : p.origem === "importado"
          ? p.metodoLivre?.trim() || "Histórico importado"
          : p.pagamento_metodo
            ? METODOS[p.pagamento_metodo]
            : "Não informado";
    const m = metodos.get(metodo) ?? { pedidos: 0, receita: 0 };
    metodos.set(metodo, { pedidos: m.pedidos + 1, receita: m.receita + p.valor_total });

    if (p.cliente_id) porCliente.set(p.cliente_id, (porCliente.get(p.cliente_id) ?? 0) + 1);

    for (const i of p.itens) {
      itensVendidos += i.quantidade;
      if (i.preco_original !== undefined && i.preco_original > i.preco) descontoDado += (i.preco_original - i.preco) * i.quantidade;
      const x = produtos.get(i.nome) ?? { quantidade: 0, receita: 0 };
      produtos.set(i.nome, { quantidade: x.quantidade + i.quantidade, receita: x.receita + i.quantidade * i.preco });
    }
  }

  const ordenar = (m: Map<string, { pedidos: number; receita: number }>) =>
    [...m.entries()].map(([nome, v]) => ({ nome, pedidos: v.pedidos, receita: arred(v.receita) })).sort((a, b) => b.receita - a.receita);

  const todosProdutos = [...produtos.entries()]
    .map(([nome, v]) => ({ nome, quantidade: v.quantidade, receita: arred(v.receita) }))
    .sort((a, b) => b.quantidade - a.quantidade || b.receita - a.receita);

  return {
    pedidos: pedidos.length,
    faturamento: arred(faturamento),
    ticketMedio: pedidos.length ? arred(faturamento / pedidos.length) : 0,
    itensVendidos,
    taxasEntrega: arred(taxasEntrega),
    pedidosEntrega,
    descontoDado: arred(descontoDado),
    clientesDistintos: porCliente.size,
    clientesRecorrentes: [...porCliente.values()].filter((n) => n >= 2).length,
    maisVendidos: todosProdutos.slice(0, 10),
    produtos: todosProdutos,
    porDiaSemana: dias.map((d) => ({ ...d, receita: arred(d.receita) })),
    porHora: [...horas.entries()].map(([hora, n]) => ({ hora, pedidos: n })).sort((a, b) => a.hora - b.hora),
    porOrigem: ordenar(origens).map(({ nome, ...r }) => ({ origem: nome, ...r })),
    porMetodo: ordenar(metodos).map(({ nome, ...r }) => ({ metodo: nome, ...r })),
  };
}

/** Pedidos por dia da semana (0 = domingo) e hora cheia, fuso de São Paulo. */
export function mapaDeCalor(pedidos: Pick<PedidoRelatorio, "criado_em">[]): { matriz: number[][]; max: number } {
  const matriz = Array.from({ length: 7 }, () => Array.from({ length: 24 }, () => 0));
  let max = 0;
  for (const p of pedidos) {
    const { dia, hora } = diaEHoraSP(p.criado_em);
    matriz[dia][hora] += 1;
    if (matriz[dia][hora] > max) max = matriz[dia][hora];
  }
  return { matriz, max };
}

export const NOMES_DIAS = DIAS;
