"use client";

import { ROTULO_NA_ENTREGA } from "@/lib/pagamento/na-entrega";
import { useMemo, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { Download, TriangleAlert } from "lucide-react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { AppShell } from "@/components/admin/mesaviva/app-shell";
import { EmptyState, FUNDO_SITUACAO, KpiCard, PageHeader, Panel, PanelHeader, SearchBox, Segmented } from "@/components/admin/mesaviva/shared";
import { Button } from "@/components/ui/shadcn/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/shadcn/table";
import { dataSP } from "@/lib/fuso";
import { diaNoFuso, somarDias } from "@/lib/financas/periodo";
import { formatDataHora, formatMoney } from "@/lib/format";
import { baixarCSV } from "@/lib/csv";
import type { Transacao } from "@/lib/data/financas-admin";
import type { ResumoCanais } from "@/lib/data/conciliacao";
import { AbasFinancas } from "./AbasFinancas";
import { INICIO_DE_TUDO, Periodo } from "./Periodo";
import { ResumoCanal } from "./ResumoCanal";
import { NomeMarca } from "@/components/admin/visoes/NomeMarca";
import { ChannelLogo } from "@/components/admin/mesaviva/origem-badge";

const MESES_ABREV = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const metodoLabel: Record<string, string> = { ...ROTULO_NA_ENTREGA, pix: "Pix", debito: "Débito", credito: "Crédito", dinheiro: "Dinheiro", fiado: "Fiado", misto: "Dividido" };
const situacaoDe = (status: string) => (status === "cancelado" ? "Cancelada" : "Aprovada");
const metodoDe = (t: Transacao) => (t.metodo ? (metodoLabel[t.metodo] ?? t.metodo) : t.gateway);
const codigoDe = (t: Transacao) => `#${t.codigo ?? t.pedido_id.slice(0, 8)}`;
const CAMPO = "min-h-11 min-w-0 rounded-md border border-admin-input bg-admin-card px-3 text-sm font-bold sm:min-h-10";

function SeloVenda({ status }: { status: string }) {
  return <span className={`inline-flex whitespace-nowrap rounded-[5px] px-2.5 py-1 text-xs font-bold ${status === "cancelado" ? FUNDO_SITUACAO.erro : FUNDO_SITUACAO.pronto}`}>{situacaoDe(status)}</span>;
}

const POR_PAGINA = 20;

const variacao = (atual: number, anterior: number) => {
  if (anterior === 0) return atual > 0 ? "+100%" : undefined;
  const pct = ((atual - anterior) / anterior) * 100;
  return `${pct >= 0 ? "+" : ""}${pct.toFixed(1).replace(".", ",")}%`;
};

export function FinancasView({
  nomeLoja,
  transacoes,
  temIfood = false,
  aba,
  de,
  ate,
  fuso,
  resumo,
  demonstracao,
}: {
  nomeLoja: string;
  transacoes: Transacao[];
  temIfood?: boolean;
  aba: "resumo" | "transacoes";
  de: string;
  ate: string;
  fuso: string;
  resumo: ResumoCanais | null;
  demonstracao?: boolean;
}) {
  const router = useRouter();
  const { lojaSlug } = useParams<{ lojaSlug: string }>();
  const [visiveis, setVisiveis] = useState(POR_PAGINA);
  const [hoje] = useState(() => dataSP(new Date()));
  // trocou o período: a lista volta pro começo
  const [periodoVisto, setPeriodoVisto] = useState(`${de}|${ate}`);
  if (periodoVisto !== `${de}|${ate}`) {
    setPeriodoVisto(`${de}|${ate}`);
    setVisiveis(POR_PAGINA);
  }
  const tudo = de === INICIO_DE_TUDO;
  const dias = Math.round((Date.parse(ate) - Date.parse(de)) / 86_400_000) + 1;

  // um período só: os mesmos dias do resumo por canal, no fuso da loja
  const { noPeriodo, doAnterior } = useMemo(() => {
    const entre = (a: string, b: string) =>
      transacoes.filter((t) => {
        const d = diaNoFuso(t.criado_em, fuso);
        return d >= a && d <= b;
      });
    return { noPeriodo: entre(de, ate), doAnterior: tudo ? null : entre(somarDias(de, -dias), somarDias(de, -1)) };
  }, [transacoes, de, ate, fuso, tudo, dias]);

  // faturamento só conta pedido aprovado; cancelado aparece à parte
  const aprovadas = useMemo(() => noPeriodo.filter((t) => t.status !== "cancelado"), [noPeriodo]);
  const canceladas = useMemo(() => noPeriodo.filter((t) => t.status === "cancelado"), [noPeriodo]);
  const somar = (lista: Transacao[], campo: "valor" | "valor_liquido" | "taxa_gateway") => lista.reduce((s, t) => s + t[campo], 0);
  const faturamento = somar(aprovadas, "valor");
  const receitaLiquida = somar(aprovadas, "valor_liquido");
  const taxas = somar(aprovadas, "taxa_gateway");
  // cancelado com estorno pendente ainda não voltou pro cliente: não conta como reembolsado
  const valorReembolsado = somar(canceladas.filter((t) => t.estorno_status !== "pendente"), "valor");
  const valorAEstornar = somar(canceladas.filter((t) => t.estorno_status === "pendente"), "valor");
  const comissoes = aprovadas.reduce((s, t) => s + (t.comissao_plataforma ?? 0), 0);
  const semTaxa = aprovadas.filter((t) => t.taxa_pendente).length;
  const [conciliando, setConciliando] = useState(false);
  const [avisoConciliacao, setAvisoConciliacao] = useState<string | null>(null);
  async function conciliar() {
    setConciliando(true);
    setAvisoConciliacao(null);
    try {
      const r = await fetch("/api/pagamento/conciliar-taxa", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ lojaSlug }) });
      const dados = await r.json();
      if (!r.ok) throw new Error(dados.error);
      setAvisoConciliacao(dados.gravadas > 0 ? `${dados.gravadas} ${dados.gravadas === 1 ? "taxa registrada" : "taxas registradas"}.` : "O Mercado Pago ainda não informou a taxa. Tente mais tarde.");
      if (dados.gravadas > 0) router.refresh();
    } catch {
      setAvisoConciliacao("Não deu pra buscar as taxas agora. Tente de novo.");
    } finally {
      setConciliando(false);
    }
  }
  const anteriorAprovadas = doAnterior?.filter((t) => t.status !== "cancelado") ?? null;
  const faturamentoAnterior = anteriorAprovadas ? somar(anteriorAprovadas, "valor") : null;

  const [visao, setVisao] = useState<"Por dia" | "Por mês">("Por dia");

  // por dia: dentro do período escolhido (com dias vazios preenchidos, até um ano).
  // por mês: as mesmas vendas agrupadas por mês.
  const evolucaoDiaria = useMemo(() => {
    const porDia = new Map<string, number>();
    aprovadas.forEach((t) => {
      const dia = diaNoFuso(t.criado_em, fuso);
      porDia.set(dia, (porDia.get(dia) ?? 0) + t.valor);
    });
    let lista: string[];
    if (tudo || dias > 366) {
      lista = [...porDia.keys()].sort();
    } else {
      lista = Array.from({ length: Math.max(0, dias) }, (_, i) => somarDias(de, i));
    }
    return lista.map((d) => ({ label: `${d.slice(8)}/${d.slice(5, 7)}`, valor: porDia.get(d) ?? 0 }));
  }, [aprovadas, de, fuso, tudo, dias]);

  const evolucaoMensal = useMemo(() => {
    const porMes = new Map<string, number>();
    aprovadas.forEach((t) => {
      const mes = diaNoFuso(t.criado_em, fuso).slice(0, 7);
      porMes.set(mes, (porMes.get(mes) ?? 0) + t.valor);
    });
    const meses = [...porMes.keys()].sort();
    return meses.map((m) => {
      const [ano, mes] = m.split("-");
      return { label: `${MESES_ABREV[Number(mes) - 1]}/${ano.slice(2)}`, valor: porMes.get(m)! };
    });
  }, [aprovadas, fuso]);

  const evolucao = visao === "Por dia" ? evolucaoDiaria : evolucaoMensal;

  const ticketMedio = aprovadas.length > 0 ? faturamento / aprovadas.length : 0;

  const porMetodo = useMemo(() => {
    const mapa = new Map<string, { qtd: number; valor: number }>();
    aprovadas.forEach((t) => {
      const nome = t.metodo ? (metodoLabel[t.metodo] ?? t.metodo) : t.gateway;
      const atual = mapa.get(nome) ?? { qtd: 0, valor: 0 };
      mapa.set(nome, { qtd: atual.qtd + 1, valor: atual.valor + t.valor });
    });
    return [...mapa.entries()].map(([nome, v]) => ({ nome, ...v })).sort((x, y) => y.valor - x.valor);
  }, [aprovadas]);

  // busca e filtros só escondem linhas da lista: não mudam os totais
  const [busca, setBusca] = useState("");
  const [situacao, setSituacao] = useState("");
  const [metodo, setMetodo] = useState("");
  const termo = busca.trim().toLowerCase();
  const filtradas = noPeriodo.filter(
    (t) =>
      (!situacao || situacaoDe(t.status) === situacao) &&
      (!metodo || metodoDe(t) === metodo) &&
      (!termo || `${codigoDe(t)} ${formatDataHora(t.criado_em)} ${formatMoney(t.valor)} ${metodoDe(t)}`.toLowerCase().includes(termo)),
  );
  const filtrando = !!(termo || situacao || metodo);
  const metodos = [...new Set(noPeriodo.map(metodoDe))];
  const filtrar = (definir: (v: string) => void) => (v: string) => {
    definir(v);
    setVisiveis(POR_PAGINA);
  };

  function exportarCsv() {
    const dec = (n: number) => n.toFixed(2).replace(".", ",");
    baixarCSV(`receita-${dataSP(new Date())}.csv`, [
      ["Data", "Valor", "Taxa", ...(comissoes > 0 ? ["Taxa TeiFood"] : []), "Valor líquido", "Método", "Status"],
      ...filtradas.map((t) => [
        formatDataHora(t.criado_em),
        dec(t.valor),
        t.taxa_pendente ? "a conciliar" : dec(t.taxa_gateway),
        ...(comissoes > 0 ? [dec(t.comissao_plataforma ?? 0)] : []),
        t.taxa_pendente ? "pendente" : dec(t.valor_liquido),
        metodoDe(t),
        situacaoDe(t.status),
      ]),
    ]);
  }

  return (
    <AppShell lojaSlug={lojaSlug} nomeLoja={nomeLoja}>
      <div className="space-y-6">
        <PageHeader title="Financeiro" action={<Periodo de={de} ate={ate} hoje={hoje} />} />
        <AbasFinancas lojaSlug={lojaSlug} ativa={aba} />

        {aba === "resumo" && (
        <section className="space-y-2">
          <h2 className="text-sm font-extrabold">
            Pedidos pagos no site
            {temIfood && <span className="font-medium text-admin-muted-foreground"> · <span className="mr-1 inline-block align-text-bottom"><ChannelLogo origem="ifood" altura={14} /></span>iFood fica fora destes números (o iFood repassa direto à sua conta)</span>}
          </h2>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 [&_p]:whitespace-nowrap max-sm:[&_p]:text-lg">
            <KpiCard label="Vendido" value={formatMoney(faturamento)} caption={`${aprovadas.length} ${aprovadas.length === 1 ? "pedido" : "pedidos"}`} />
            <KpiCard label="Taxas" value={formatMoney(-(taxas + comissoes))} situacao={taxas + comissoes > 0 ? "erro" : undefined} />
            <KpiCard label="Líquido" value={formatMoney(receitaLiquida)} situacao={semTaxa > 0 ? "pendente" : "pronto"} caption={semTaxa > 0 ? "parcial" : undefined} />
            <KpiCard
              label="Ticket médio"
              value={formatMoney(ticketMedio)}
              caption={faturamentoAnterior !== null && variacao(faturamento, faturamentoAnterior) ? `vendido ${variacao(faturamento, faturamentoAnterior)} em relação ao período anterior` : undefined}
            />
          </div>
          <ul className="space-y-0.5 text-xs text-admin-muted-foreground">
            <li>
              <b>Líquido = vendido − taxa do gateway{comissoes > 0 ? " − taxa TeiFood" : ""}.</b>
              {comissoes > 0 && ` Taxa do gateway ${formatMoney(taxas)} e taxa TeiFood ${formatMoney(comissoes)}.`}
              {semTaxa > 0 && " Venda ainda sem taxa informada entra pelo valor sem essa taxa."}
            </li>
            <li>
              Reembolsados: <span className={valorReembolsado > 0 ? "font-bold text-sit-erro" : "font-bold"}>{formatMoney(valorReembolsado)}</span>. Não saem do líquido: pedido cancelado já fica fora do vendido.
            </li>
          </ul>
        </section>
        )}

        {(semTaxa > 0 || valorAEstornar > 0) && (
          <div role="status" className="space-y-2 rounded-mv border border-admin-border bg-sit-preparo-suave px-4 py-3 text-sm">
            {semTaxa > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span>
                  <TriangleAlert aria-hidden className="mr-1.5 inline size-4 align-text-bottom text-sit-preparo" />
                  <b>Líquido pendente de conciliação:</b> {semTaxa === 1 ? "1 venda ainda não tem" : `${semTaxa} vendas ainda não têm`} a taxa informada pelo <NomeMarca texto="Mercado Pago" />.
                </span>
                <Button variant="outline" size="sm" disabled={conciliando} onClick={conciliar}>
                  {conciliando ? "Buscando..." : "Buscar taxas"}
                </Button>
              </div>
            )}
            {valorAEstornar > 0 && (
              <p className="text-sit-erro">
                <b>Estorno pendente: {formatMoney(valorAEstornar)}.</b> São pedidos pagos e cancelados por falta de estoque. O valor só conta como reembolsado depois que você confirmar a devolução em Estoque.
              </p>
            )}
            {avisoConciliacao && <p className="text-admin-muted-foreground">{avisoConciliacao}</p>}
          </div>
        )}

        {aba === "resumo" && (<>
        {demonstracao && <p className="w-fit rounded-md bg-admin-muted px-3 py-1 text-xs font-semibold">Demonstração</p>}
        <div className="grid items-start gap-4 xl:grid-cols-2">
        <Panel className="min-w-0">
          <PanelHeader
            title="Evolução das vendas"
            description={visao === "Por dia" ? "Vendas pagas no site, por dia" : "Vendas pagas no site, por mês"}
            action={<Segmented items={["Por dia", "Por mês"]} value={visao} onChange={(v) => setVisao(v as "Por dia" | "Por mês")} />}
          />
          <div className="h-64 p-3 sm:h-72 sm:p-5">
            <ResponsiveContainer>
              <BarChart data={evolucao} margin={{ left: -20, right: 5 }}>
                <CartesianGrid vertical={false} stroke="var(--admin-border)" />
                <XAxis dataKey="label" tickLine={false} axisLine={false} fontSize={11} minTickGap={20} />
                <YAxis tickLine={false} axisLine={false} fontSize={11} />
                <Tooltip
                  cursor={{ fill: "var(--admin-muted)" }}
                  formatter={(v) => [formatMoney(Number(v)), ""]}
                  contentStyle={{ borderRadius: 6, border: "1px solid var(--admin-border)", fontSize: 11, padding: "4px 8px", whiteSpace: "nowrap" }}
                  itemStyle={{ fontSize: 11, padding: 0, whiteSpace: "nowrap" }}
                  labelStyle={{ fontSize: 11, marginBottom: 0 }}
                  wrapperStyle={{ whiteSpace: "nowrap" }}
                />
                <Bar dataKey="valor" fill="var(--mv-despachar)" radius={[5, 5, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Panel>
        {resumo && <ResumoCanal resumo={resumo} />}
        </div>

        {porMetodo.length === 0 ? null : (
          <Panel>
            <PanelHeader title="Formas de pagamento" description="Vendas pagas no site, no período" />
            <div className="divide-y divide-admin-border">
              {porMetodo.map((m) => (
                <div key={m.nome} className="flex items-center gap-2 px-4 py-3 text-sm sm:gap-4 sm:px-5">
                  <span className="w-16 font-medium sm:w-24"><NomeMarca texto={m.nome} /></span>
                  <div className="h-2 flex-1 overflow-hidden rounded-full bg-admin-muted">
                    <div className="h-full rounded-full bg-admin-primary" style={{ width: `${faturamento > 0 ? (m.valor / faturamento) * 100 : 0}%` }} />
                  </div>
                  <span className="w-12 text-right text-admin-muted-foreground">{faturamento > 0 ? Math.round((m.valor / faturamento) * 100) : 0}%</span>
                  <span className="w-24 text-right font-semibold tabular-nums sm:w-28">{formatMoney(m.valor)}</span>
                  <span className="hidden w-20 text-right text-admin-muted-foreground sm:block">{m.qtd} {m.qtd === 1 ? "pedido" : "pedidos"}</span>
                </div>
              ))}
            </div>
          </Panel>
        )}
        </>)}

        {aba === "transacoes" && (<>
        <div className="flex flex-wrap gap-2">
          <SearchBox placeholder="Buscar transação" value={busca} onChange={filtrar(setBusca)} className="sm:w-auto sm:flex-1" />
          <select aria-label="Status" className={`${CAMPO} flex-1 sm:flex-none`} value={situacao} onChange={(e) => filtrar(setSituacao)(e.target.value)}>
            <option value="">Todos os status</option>
            <option>Aprovada</option>
            <option>Cancelada</option>
          </select>
          <select aria-label="Forma de pagamento" className={`${CAMPO} flex-1 sm:flex-none`} value={metodo} onChange={(e) => filtrar(setMetodo)(e.target.value)}>
            <option value="">Todas as formas</option>
            {metodos.map((m) => <option key={m}>{m}</option>)}
          </select>
        </div>

        <Panel>
          <PanelHeader
            title="Transações"
            description={filtrando ? `${filtradas.length} de ${noPeriodo.length} no período` : `${noPeriodo.length} no período`}
            action={
              filtradas.length > 0 ? (
                <Button variant="outline" size="sm" onClick={exportarCsv}>
                  <Download /> Exportar CSV
                </Button>
              ) : undefined
            }
          />
          {noPeriodo.length === 0 ? (
            <EmptyState illustration="receipt" title="Nenhuma transação no período" description="Assim que um pedido for pago, ele aparece aqui." />
          ) : filtradas.length === 0 ? (
            <p className="p-6 text-center text-sm text-admin-muted-foreground">Nenhuma transação com esse filtro.</p>
          ) : (
            <>
              <ul className="divide-y divide-admin-border md:hidden">
                {filtradas.slice(0, visiveis).map((t) => (
                  <li key={t.id} className="flex items-center justify-between gap-3 px-4 py-3">
                    <div className="min-w-0">
                      <p className="font-extrabold tabular-nums">{formatMoney(t.valor)}</p>
                      <p className="truncate text-xs text-admin-muted-foreground">
                        {codigoDe(t)} · {formatDataHora(t.criado_em)} · {metodoDe(t)}
                      </p>
                      {t.taxa_pendente && <p className="text-xs text-admin-muted-foreground">líquido pendente</p>}
                      {(t.taxa_gateway > 0 || !!t.comissao_plataforma) && !t.taxa_pendente && <p className="text-xs text-admin-muted-foreground">líquido {formatMoney(t.valor_liquido)}{t.comissao_plataforma ? ` (taxa TeiFood ${formatMoney(t.comissao_plataforma)})` : ""}</p>}
                    </div>
                    <SeloVenda status={t.status} />
                  </li>
                ))}
              </ul>
              <div className="hidden overflow-x-auto md:block">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="pl-5">Pedido</TableHead>
                      <TableHead>Data</TableHead>
                      <TableHead>Valor</TableHead>
                      <TableHead>Taxa</TableHead>
                      {comissoes > 0 && <TableHead>Taxa TeiFood</TableHead>}
                      <TableHead>Valor líquido</TableHead>
                      <TableHead>Método</TableHead>
                      <TableHead>Status</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filtradas.slice(0, visiveis).map((t) => (
                      <TableRow key={t.id}>
                        <TableCell className="pl-5 font-semibold">{codigoDe(t)}</TableCell>
                        <TableCell className="text-admin-muted-foreground">{formatDataHora(t.criado_em)}</TableCell>
                        <TableCell className="font-semibold">{formatMoney(t.valor)}</TableCell>
                        <TableCell>{t.taxa_pendente ? <span className="text-xs text-admin-muted-foreground">a conciliar</span> : t.taxa_gateway > 0 ? formatMoney(t.taxa_gateway) : "—"}</TableCell>
                        {comissoes > 0 && <TableCell>{t.comissao_plataforma ? formatMoney(t.comissao_plataforma) : "—"}</TableCell>}
                        <TableCell className="font-semibold">{t.taxa_pendente ? <span className="text-xs font-normal text-admin-muted-foreground">pendente</span> : formatMoney(t.valor_liquido)}</TableCell>
                        <TableCell><NomeMarca texto={metodoDe(t)} /></TableCell>
                        <TableCell>
                          <SeloVenda status={t.status} />
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
              {visiveis < filtradas.length && (
                <div className="border-t border-admin-border p-4 text-center">
                  <Button variant="outline" onClick={() => setVisiveis((v) => v + POR_PAGINA)}>
                    Ver mais ({filtradas.length - visiveis} restantes)
                  </Button>
                </div>
              )}
            </>
          )}
        </Panel>
        </>)}
      </div>
    </AppShell>
  );
}
