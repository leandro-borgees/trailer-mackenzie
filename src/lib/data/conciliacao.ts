// Leitura server-side de Finanças por canal e conciliação. Só leitura; escrita é em /api/financas/*.
import { codigoDoVinculo } from "@/lib/pedidos/codigo";
import { conciliar, type Cobertura, type Lancamento, type PedidoConc, type Repasse } from "@/lib/financas/conciliacao";
import type { OrigemExtrato, TipoLancamento } from "@/lib/financas/extrato";
import { createClient } from "@/lib/supabase/server";
import { createServiceRoleClient } from "@/lib/supabase/service-role";
import { dataSP } from "@/lib/fuso";
import { fusoDaLoja } from "@/lib/loja/horario";
import { diaNoFuso, intervaloDoPeriodo, somarDias } from "@/lib/financas/periodo";
import { somarAjustes } from "@/lib/financas/resumo";

const c = (v: number | string | null | undefined) => Math.round(Number(v ?? 0) * 100);
const PAGOS = ["recebido", "em_preparo", "finalizado", "retirado"];

export interface LinhaPedidoResumo {
  id: string;
  codigo: string;
  data: string; // dia (fuso da loja)
  canal: string;
  gateway: string | null;
  brutoCentavos: number;
  descontoCentavos: number | null; // null = desconto desconhecido (sem preco_original)
  freteCentavos: number;
  taxaCentavos: number | null; // null = taxa pendente/desconhecida
  /** taxa fixa da plataforma retida nesta venda; separada da taxa do gateway */
  comissaoCentavos?: number;
  cancelado: boolean;
  origemTaxa: string;
}

export interface GrupoResumo {
  chave: string;
  canal: string;
  gateway: string | null;
  pedidos: number;
  brutoCentavos: number;
  descontoCentavos: number;
  descontoDesconhecido: number;
  freteCentavos: number;
  taxasCentavos: number;
  comissaoCentavos?: number;
  taxasPendentes: number;
  canceladosCentavos: number;
  /** null = não dá pra calcular sem inventar */
  liquidoEsperadoCentavos: number | null;
  /** ajustes do extrato (só tipo "ajuste"), pela data do lançamento; fora do bruto, das taxas e do líquido acima */
  ajustesCentavos: number;
  ajustesLinhas: number;
  /** líquido esperado + ajustes; null quando o líquido é desconhecido */
  liquidoComAjustesCentavos: number | null;
  motivoSemLiquido: string | null;
  linhas: LinhaPedidoResumo[];
}

export interface Conta { id: string; nome: string; provedor: string }

export interface ResumoCanais {
  contas?: Conta[];
  conta?: string | null;
  fuso: string;
  de: string;
  ate: string;
  grupos: GrupoResumo[];
}

export interface LancamentoView extends Lancamento {
  linha: number;
  descricao: string | null;
  loteNome: string;
  bruto: Record<string, string>;
  possivelDuplicidade: boolean;
  vinculo: { id: string; motivo: string; pedidoId: string | null; repasse: string | null } | null;
}

export interface DadosConciliacao {
  contas?: Conta[];
  disponivel: boolean;
  fuso: string;
  repasses: Repasse[];
  lancamentos: LancamentoView[];
  lotes: { id: string; origem: string; nome: string; ini: string; fim: string; novas: number; duplicadas: number; criadoEm: string; desfeito: boolean }[];
  pedidos: { id: string; codigo: string; canal: string; gateway: string | null; valorCentavos: number; taxaCentavos: number | null; comissaoCentavos?: number; data: string }[];
  revisoes: { repasseId: string; nota: string; criadoEm: string }[];
}

async function autorizar(lojaId: string) {
  const supabase = await createClient();
  const { data } = await supabase.rpc("is_admin_da_loja", { p_loja_id: lojaId });
  return data === true;
}

async function contasMarketplace(lojaId: string): Promise<Conta[]> {
  const { data } = await createServiceRoleClient().from("loja_integracoes").select("id, nome_curto, merchant_nome, provedor").eq("loja_id", lojaId).in("provedor", ["ifood", "99food"]);
  return (data ?? []).map((i) => ({ id: i.id as string, nome: (i.nome_curto as string | null)?.trim() || (i.merchant_nome as string | null)?.trim() || "Conta", provedor: i.provedor as string })).map((x) => ({ ...x, nome: `${x.nome} (${x.provedor === "ifood" ? "iFood" : "99Food"})` }));
}

async function pedidosDaLoja(lojaId: string, desdeUTC: string, ateUTC?: string) {
  const servico = createServiceRoleClient();
  const todas: Record<string, unknown>[] = [];
  for (let i = 0; i < 10; i++) {
    let consulta = servico
      .from("pedidos")
      .select("id, status, valor_total, cupom_desconto, taxa_entrega, pagamento_gateway, pagamento_referencia, origem, origem_pedido_id, origem_codigo, numero, origem_dados, criado_em, estoque_pendente_em, integracao_id, recebimento_pendente, pedido_itens(quantidade, preco_no_momento, preco_original)")
      .eq("loja_id", lojaId)
      .gte("criado_em", desdeUTC);
    if (ateUTC) consulta = consulta.lt("criado_em", ateUTC);
    const { data, error } = await consulta.order("criado_em", { ascending: false }).range(i * 1000, i * 1000 + 999);
    if (error || !data) break;
    todas.push(...(data as Record<string, unknown>[]));
    if (data.length < 1000) break;
  }
  const ids = todas.map((p) => p.id as string);
  const taxas = new Map<string, number>();
  const comissoes = new Map<string, number>();
  // sem a migration da comissão a coluna não existe: lê como antes
  const temComissao = (await servico.from("gateway_taxas").select("comissao").limit(1)).error?.code !== "42703";
  for (let i = 0; i < ids.length; i += 200) {
    const { data } = await servico.from("gateway_taxas").select(temComissao ? "pedido_id, taxa, comissao" : "pedido_id, taxa").in("pedido_id", ids.slice(i, i + 200));
    for (const t of (data ?? []) as unknown as { pedido_id: string; taxa: number; comissao?: number }[]) {
      taxas.set(t.pedido_id, c(t.taxa));
      if (Number(t.comissao)) comissoes.set(t.pedido_id, c(t.comissao as number));
    }
  }
  return { pedidos: todas, taxas, comissoes };
}

type PedidoBruto = Record<string, unknown> & { pedido_itens?: { quantidade: number; preco_no_momento: number; preco_original: number | null }[] };

export async function getResumoCanais(lojaId: string, uf: string | null, de: string, ate: string, conta: string | null = null): Promise<ResumoCanais | null> {
  if (!(await autorizar(lojaId))) return null;
  const fuso = fusoDaLoja(uf);
  // período no fuso da LOJA: o dia começa e termina à meia-noite de lá
  const { inicio, fim } = intervaloDoPeriodo(de, ate, fuso);
  const { pedidos, taxas, comissoes } = await pedidosDaLoja(lojaId, inicio.toISOString(), fim.toISOString());
  const dia = (iso: string) => diaNoFuso(iso, fuso);
  const grupos = new Map<string, GrupoResumo>();
  for (const p of pedidos as PedidoBruto[]) {
    if (conta && p.integracao_id !== conta) continue;
    if (p.recebimento_pendente) continue; // ainda não recebido: não é venda
    const criado = p.criado_em as string;
    const status = p.status as string;
    const cancelado = status === "cancelado";
    const pago = PAGOS.includes(status) || (cancelado && !!p.estoque_pendente_em);
    if (!pago && !cancelado) continue;
    const canal = (p.origem as string) ?? "proprio";
    const gateway = canal === "proprio" ? ((p.pagamento_gateway as string) ?? null) : null;
    const chave = `${canal}|${gateway ?? ""}`;
    const g = grupos.get(chave) ?? { chave, canal, gateway, pedidos: 0, brutoCentavos: 0, descontoCentavos: 0, descontoDesconhecido: 0, freteCentavos: 0, taxasCentavos: 0, taxasPendentes: 0, canceladosCentavos: 0, liquidoEsperadoCentavos: null, ajustesCentavos: 0, ajustesLinhas: 0, liquidoComAjustesCentavos: null, motivoSemLiquido: null, linhas: [] };
    const bruto = c(p.valor_total as number);
    let desconto: number | null = c(p.cupom_desconto as number);
    for (const it of p.pedido_itens ?? []) {
      if (it.preco_original == null) { desconto = null; break; }
      desconto += Math.max(0, c(it.preco_original) - c(it.preco_no_momento)) * it.quantidade;
    }
    const dados = (p.origem_dados ?? {}) as { taxa_entrega?: number };
    const frete = canal === "ifood" || canal === "99food" ? c(dados.taxa_entrega) : c(p.taxa_entrega as number);
    const taxa = canal === "balcao" || gateway === "na_entrega" ? 0 : canal === "proprio" && taxas.has(p.id as string) ? taxas.get(p.id as string)! : null;
    const comissao = comissoes.get(p.id as string) ?? 0;
    const linha: LinhaPedidoResumo = { comissaoCentavos: comissao, id: p.id as string, codigo: codigoDoVinculo(p.id as string, p), data: dia(criado), canal, gateway, brutoCentavos: bruto, descontoCentavos: desconto, freteCentavos: frete, taxaCentavos: taxa, cancelado, origemTaxa: gateway === "na_entrega" ? "recebido na loja (não informada)" : canal === "balcao" ? "balcão (não informada)" : canal === "ifood" ? "iFood (comissão não informada)" : canal === "99food" ? "99Food (comissão não informada)" : taxa === null ? "pendente no gateway" : "gateway" };
    if (linha.data < de || linha.data > ate) continue;
    g.linhas.push(linha);
    if (cancelado) g.canceladosCentavos += bruto;
    else {
      g.pedidos += 1;
      g.brutoCentavos += bruto;
      g.freteCentavos += frete;
      if (desconto === null) g.descontoDesconhecido += 1;
      else g.descontoCentavos += desconto;
      if (taxa === null) g.taxasPendentes += 1;
      else g.taxasCentavos += taxa;
      if (comissao) g.comissaoCentavos = (g.comissaoCentavos ?? 0) + comissao;
    }
    grupos.set(chave, g);
  }
  // ajustes de extrato: uma vez por lançamento, só tipo "ajuste" (ver src/lib/financas/resumo.ts)
  let ajustesQ = (await createClient())
    .from("extrato_lancamentos")
    .select("id, origem, tipo, valor_centavos, data")
    .eq("loja_id", lojaId)
    .eq("tipo", "ajuste")
    .is("desfeito_em", null)
    .gte("data", de)
    .lte("data", ate)
    .limit(5000);
  if (conta) ajustesQ = ajustesQ.eq("integracao_id", conta);
  const lq = await ajustesQ;
  if (!lq.error) {
    const ajustes = somarAjustes((lq.data ?? []).map((l) => ({ id: l.id as string, origem: l.origem as OrigemExtrato, tipo: l.tipo as TipoLancamento, valorCentavos: Number(l.valor_centavos), data: l.data as string })), de, ate);
    for (const [chave, a] of ajustes) {
      const [canal, gateway] = chave.split("|");
      const g = grupos.get(chave) ?? { chave, canal, gateway: gateway || null, pedidos: 0, brutoCentavos: 0, descontoCentavos: 0, descontoDesconhecido: 0, freteCentavos: 0, taxasCentavos: 0, taxasPendentes: 0, canceladosCentavos: 0, liquidoEsperadoCentavos: null, ajustesCentavos: 0, ajustesLinhas: 0, liquidoComAjustesCentavos: null, motivoSemLiquido: null, linhas: [] };
      g.ajustesCentavos = a.centavos;
      g.ajustesLinhas = a.linhas;
      grupos.set(chave, g);
    }
  }
  for (const g of grupos.values()) {
    if (g.canal === "99food") g.motivoSemLiquido = "Comissão e repasse da 99Food só aparecem depois de importar o extrato.";
    else if (g.gateway === "na_entrega") g.motivoSemLiquido = "Recebido pela loja: a taxa da maquininha ou do vale não passa pelo sistema.";
    else if (g.canal === "balcao") g.motivoSemLiquido = "Venda de balcão: o dinheiro está no Caixa; a taxa da maquininha não passa pelo sistema.";
    else if (g.canal === "ifood") g.motivoSemLiquido = "Comissão e repasse do iFood só aparecem depois de importar o extrato.";
    else if (g.taxasPendentes > 0) g.motivoSemLiquido = `${g.taxasPendentes} ${g.taxasPendentes === 1 ? "venda" : "vendas"} com taxa ainda não informada pelo gateway.`;
    else if (g.canal === "banco") g.motivoSemLiquido = "Lançamentos de banco não pertencem a um canal de venda.";
    else g.liquidoEsperadoCentavos = g.brutoCentavos - g.taxasCentavos - (g.comissaoCentavos ?? 0);
    if (g.liquidoEsperadoCentavos !== null) g.liquidoComAjustesCentavos = g.liquidoEsperadoCentavos + g.ajustesCentavos;
  }
  return { contas: await contasMarketplace(lojaId), conta, fuso, de, ate, grupos: [...grupos.values()].sort((a, b) => b.brutoCentavos - a.brutoCentavos) };
}

export async function getDadosConciliacao(lojaId: string, uf: string | null): Promise<DadosConciliacao | null> {
  if (!(await autorizar(lojaId))) return null;
  const fuso = fusoDaLoja(uf);
  const vazio: DadosConciliacao = { disponivel: false, fuso, repasses: [], lancamentos: [], lotes: [], pedidos: [], revisoes: [] };
  const supabase = await createClient();
  const lotesQ = await supabase.from("extrato_lotes").select("id, origem, arquivo_nome, periodo_ini, periodo_fim, linhas_novas, linhas_duplicadas, criado_em, desfeito_em, integracao_id").eq("loja_id", lojaId).order("criado_em", { ascending: false }).limit(100);
  if (lotesQ.error) return vazio; // migração ainda não aplicada
  const lotes = lotesQ.data ?? [];
  const nomeLote = new Map(lotes.map((l) => [l.id as string, l.arquivo_nome as string]));
  const [lancQ, vincQ, revQ] = await Promise.all([
    supabase.from("extrato_lancamentos").select("id, lote_id, origem, linha, data, tipo, valor_centavos, descricao, repasse, pedido_ref, previsto_para, possivel_duplicidade, bruto, integracao_id").eq("loja_id", lojaId).is("desfeito_em", null).order("data", { ascending: false }).limit(5000),
    supabase.from("extrato_vinculos").select("id, lancamento_id, pedido_id, repasse_chave, motivo").eq("loja_id", lojaId).is("desfeito_em", null),
    supabase.from("extrato_revisoes").select("repasse_id, nota, criado_em").eq("loja_id", lojaId).order("criado_em", { ascending: false }).limit(300),
  ]);
  const vinc = new Map((vincQ.data ?? []).map((v) => [v.lancamento_id as string, v]));
  const lancamentos: LancamentoView[] = (lancQ.data ?? []).map((l) => {
    const v = vinc.get(l.id as string);
    return {
      id: l.id as string,
      origem: l.origem as OrigemExtrato,
      tipo: l.tipo as TipoLancamento,
      valorCentavos: Number(l.valor_centavos),
      data: l.data as string,
      // vínculo manual a um repasse substitui a chave do arquivo
      repasse: (v?.repasse_chave as string | null) ?? (l.repasse as string | null),
      pedido: l.pedido_ref as string | null,
      previstoPara: l.previsto_para as string | null,
      pedidoVinculadoId: (v?.pedido_id as string | null) ?? null,
      integracaoId: (l.integracao_id as string | null) ?? null,
      linha: l.linha as number,
      descricao: l.descricao as string | null,
      loteNome: nomeLote.get(l.lote_id as string) ?? "",
      bruto: (l.bruto ?? {}) as Record<string, string>,
      possivelDuplicidade: !!l.possivel_duplicidade,
      vinculo: v ? { id: v.id as string, motivo: v.motivo as string, pedidoId: v.pedido_id as string | null, repasse: v.repasse_chave as string | null } : null,
    };
  });

  const desde = lancamentos.reduce((m, l) => (l.data < m ? l.data : m), dataSP(new Date()));
  const { pedidos, taxas, comissoes } = await pedidosDaLoja(lojaId, intervaloDoPeriodo(somarDias(desde, -60), somarDias(desde, -60), fuso).inicio.toISOString());
  const concs: PedidoConc[] = [];
  const lista: DadosConciliacao["pedidos"] = [];
  for (const p of pedidos) {
    const status = p.status as string;
    if (p.recebimento_pendente || p.pagamento_gateway === "na_entrega") continue; // recebido pela loja: sem repasse nem taxa
    if (!(PAGOS.includes(status) || (status === "aguardando_pagamento" && p.estoque_pendente_em))) continue; // pagos, inclusive os que esperam estoque
    const canal = (p.origem as string) ?? "proprio";
    const gateway = canal === "proprio" ? (p.pagamento_gateway as string) : null;
    const id = p.id as string;
    const taxa = canal === "proprio" && taxas.has(id) ? taxas.get(id)! : null;
    const refs = [id, id.slice(0, 8), p.pagamento_referencia, p.origem_pedido_id, p.origem_codigo].filter((x): x is string => typeof x === "string" && x.length > 0);
    const comissaoCentavos = comissoes.get(id) ?? 0;
    concs.push({ comissaoCentavos, id, canal, gateway, valorCentavos: c(p.valor_total as number), taxaCentavos: taxa, refs, integracaoId: (p.integracao_id as string | null) ?? null, refsCurtos: typeof p.origem_codigo === "string" ? [p.origem_codigo] : [] });
    lista.push({ comissaoCentavos, id, codigo: codigoDoVinculo(id, p), canal, gateway, valorCentavos: c(p.valor_total as number), taxaCentavos: taxa, data: new Intl.DateTimeFormat("en-CA", { timeZone: fuso }).format(new Date(p.criado_em as string)) });
  }
  const coberturas: Cobertura[] = lotes.filter((l) => !l.desfeito_em).map((l) => ({ origem: l.origem as OrigemExtrato, ini: l.periodo_ini as string, fim: l.periodo_fim as string }));
  const hoje = new Intl.DateTimeFormat("en-CA", { timeZone: fuso }).format(new Date());
  const contas = await contasMarketplace(lojaId);
  return {
    contas,
    disponivel: true,
    fuso,
    repasses: conciliar(lancamentos, concs, coberturas, hoje, ["ifood", "99food"].some((v) => contas.filter((x) => x.provedor === v).length > 1)),
    lancamentos,
    lotes: lotes.map((l) => ({ id: l.id as string, origem: l.origem as string, nome: l.arquivo_nome as string, ini: l.periodo_ini as string, fim: l.periodo_fim as string, novas: l.linhas_novas as number, duplicadas: l.linhas_duplicadas as number, criadoEm: l.criado_em as string, desfeito: !!l.desfeito_em })),
    pedidos: lista,
    revisoes: (revQ.data ?? []).map((r) => ({ repasseId: r.repasse_id as string, nota: r.nota as string, criadoEm: r.criado_em as string })),
  };
}
