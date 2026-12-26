export type PeriodoFiltro = "hoje" | "7dias" | "30dias";

export interface PeriodoStats {
  pedidos: number;
  faturamento: number;
  ticketMedio: number;
  produtoMaisVendido: string | null;
  // parte do total que veio do iFood (já incluída em pedidos/faturamento).
  // Ausente no modo mock.
  ifood?: { pedidos: number; faturamento: number };
}

export interface PedidosEmAberto {
  quantidade: number;
  valorTotal: number;
  maisAntigoMinutos: number | null;
}

export interface VendaDoDia {
  data: string; // YYYY-MM-DD (fuso America/Sao_Paulo)
  dia: string; // "dom", "seg", ...
  total: number;
}

export interface ClientesStats {
  total: number;
  novos30Dias: number;
  recorrentes: number;
}

export interface CardapioStats {
  ativos: number;
  disponiveisHoje: number;
  indisponiveis: string[];
}

export interface DashboardStats {
  clientes: ClientesStats;
  cardapio: CardapioStats;
  periodos: Record<PeriodoFiltro, { atual: PeriodoStats; anterior: PeriodoStats }>;
  pedidosEmAberto: PedidosEmAberto;
  vendas7Dias: VendaDoDia[];
}

const FUSO = "America/Sao_Paulo";
const diasSemana = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
const STATUS_PAGOS = ["recebido", "em_preparo", "finalizado", "retirado"];

function dataSP(date: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: FUSO }).format(date);
}

// America/Sao_Paulo é UTC-03:00 fixo (sem horário de verão desde 2019) —
// por isso dá pra montar o instante UTC de "00:00 em SP" só somando 3h.
function inicioDoDiaSPemUTC(dataYYYYMMDD: string): Date {
  return new Date(`${dataYYYYMMDD}T03:00:00.000Z`);
}

function addDias(data: Date, dias: number): Date {
  const nova = new Date(data);
  nova.setUTCDate(nova.getUTCDate() + dias);
  return nova;
}

function nomeDiaSemana(dataYYYYMMDD: string): string {
  const [ano, mes, dia] = dataYYYYMMDD.split("-").map(Number);
  return diasSemana[new Date(Date.UTC(ano, mes - 1, dia)).getUTCDay()];
}

interface PedidoLinha {
  id: string;
  valor_total: number;
  criado_em: string;
  origem?: string | null;
}

interface ItemLinha {
  pedido_id: string;
  nome_produto_no_momento: string;
  quantidade: number;
}

function statsParaFaixa(pedidos: PedidoLinha[], itens: ItemLinha[], inicio: Date, fim: Date): PeriodoStats {
  const doPeriodo = pedidos.filter((p) => {
    const d = new Date(p.criado_em);
    return d >= inicio && d < fim;
  });
  const idsPeriodo = new Set(doPeriodo.map((p) => p.id));
  const faturamento = doPeriodo.reduce((s, p) => s + Number(p.valor_total), 0);
  const pedidosCount = doPeriodo.length;
  const ticketMedio = pedidosCount > 0 ? faturamento / pedidosCount : 0;

  const porProduto = new Map<string, number>();
  itens
    .filter((i) => idsPeriodo.has(i.pedido_id))
    .forEach((i) => porProduto.set(i.nome_produto_no_momento, (porProduto.get(i.nome_produto_no_momento) ?? 0) + i.quantidade));
  let produtoMaisVendido: string | null = null;
  let melhorQtd = 0;
  for (const [nome, qtd] of porProduto) {
    if (qtd > melhorQtd) {
      melhorQtd = qtd;
      produtoMaisVendido = nome;
    }
  }

  const doIfood = doPeriodo.filter((p) => p.origem === "ifood");
  const ifood = { pedidos: doIfood.length, faturamento: doIfood.reduce((s, p) => s + Number(p.valor_total), 0) };

  return { pedidos: pedidosCount, faturamento, ticketMedio, produtoMaisVendido, ifood };
}

function calcularVendas7Dias(pedidos: PedidoLinha[], inicioHoje: Date): VendaDoDia[] {
  const porDia = new Map<string, number>();
  for (let i = 6; i >= 0; i--) {
    porDia.set(dataSP(addDias(inicioHoje, -i)), 0);
  }
  pedidos.forEach((p) => {
    const dia = dataSP(new Date(p.criado_em));
    if (porDia.has(dia)) porDia.set(dia, (porDia.get(dia) ?? 0) + Number(p.valor_total));
  });
  return [...porDia.entries()].map(([data, total]) => ({ data, dia: nomeDiaSemana(data), total }));
}

export async function getDashboardStats(lojaId: string): Promise<DashboardStats> {
  const { createClient } = await import("@/lib/supabase/server");
  const supabase = await createClient();

  const hoje = dataSP(new Date());
  const inicioHoje = inicioDoDiaSPemUTC(hoje);
  const fimHoje = addDias(inicioHoje, 1);
  const inicioJanela = addDias(inicioHoje, -59); // cobre os 60 dias (30 + 30 anteriores)

  const [{ data: pedidosJanela, error }, { data: abertos, error: erroAbertos }] = await Promise.all([
    supabase
      .from("pedidos")
      .select("id, valor_total, criado_em, origem")
      .eq("loja_id", lojaId)
      // só pedidos com pagamento confirmado contam como venda de verdade.
      .in("status", STATUS_PAGOS)
      .eq("recebimento_pendente", false)
      .gte("criado_em", inicioJanela.toISOString())
      .lt("criado_em", fimHoje.toISOString()),
    supabase
      .from("pedidos")
      .select("id, valor_total, criado_em")
      .eq("loja_id", lojaId)
      .in("status", ["recebido", "em_preparo"])
      .order("criado_em", { ascending: true }),
  ]);
  if (error) throw error;
  if (erroAbertos) throw erroAbertos;

  const [{ data: clientesLinhas, error: erroClientes }, { data: produtosLinhas, error: erroProdutos }] = await Promise.all([
    supabase.from("clientes_loja").select("pedidos, primeiro_pedido_em").eq("loja_id", lojaId),
    supabase.from("produtos").select("nome, disponivel_hoje").eq("loja_id", lojaId).eq("ativo", true).order("nome"),
  ]);
  if (erroClientes) throw erroClientes;
  if (erroProdutos) throw erroProdutos;

  const limiteNovos = addDias(inicioHoje, -29);
  const clientesArr = clientesLinhas ?? [];
  const clientes: ClientesStats = {
    total: clientesArr.length,
    novos30Dias: clientesArr.filter((c) => c.primeiro_pedido_em && new Date(c.primeiro_pedido_em) >= limiteNovos).length,
    recorrentes: clientesArr.filter((c) => c.pedidos >= 2).length,
  };
  const produtosArr = produtosLinhas ?? [];
  const cardapio: CardapioStats = {
    ativos: produtosArr.length,
    disponiveisHoje: produtosArr.filter((p) => p.disponivel_hoje).length,
    indisponiveis: produtosArr.filter((p) => !p.disponivel_hoje).map((p) => p.nome),
  };

  const pedidos = pedidosJanela ?? [];
  const ids = pedidos.map((p) => p.id);
  const { data: itens, error: erroItens } = ids.length
    ? await supabase.from("pedido_itens").select("pedido_id, nome_produto_no_momento, quantidade").in("pedido_id", ids)
    : { data: [] as ItemLinha[], error: null };
  if (erroItens) throw erroItens;

  const periodos: DashboardStats["periodos"] = {
    hoje: {
      atual: statsParaFaixa(pedidos, itens ?? [], inicioHoje, fimHoje),
      anterior: statsParaFaixa(pedidos, itens ?? [], addDias(inicioHoje, -1), inicioHoje),
    },
    "7dias": {
      atual: statsParaFaixa(pedidos, itens ?? [], addDias(inicioHoje, -6), fimHoje),
      anterior: statsParaFaixa(pedidos, itens ?? [], addDias(inicioHoje, -13), addDias(inicioHoje, -6)),
    },
    "30dias": {
      atual: statsParaFaixa(pedidos, itens ?? [], addDias(inicioHoje, -29), fimHoje),
      anterior: statsParaFaixa(pedidos, itens ?? [], addDias(inicioHoje, -59), addDias(inicioHoje, -29)),
    },
  };

  const abertosArr = abertos ?? [];
  const pedidosEmAberto: PedidosEmAberto = {
    quantidade: abertosArr.length,
    valorTotal: abertosArr.reduce((s, p) => s + Number(p.valor_total), 0),
    maisAntigoMinutos:
      abertosArr.length > 0 ? Math.max(0, Math.round((Date.now() - new Date(abertosArr[0].criado_em).getTime()) / 60000)) : null,
  };

  return { periodos, pedidosEmAberto, vendas7Dias: calcularVendas7Dias(pedidos, inicioHoje), clientes, cardapio };
}
