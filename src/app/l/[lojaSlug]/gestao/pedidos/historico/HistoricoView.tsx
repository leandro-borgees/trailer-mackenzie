"use client";

// "Pedidos Históricos": visão analítica de todos os pedidos pagos (inclui
// cancelados), com filtros e detalhe de cada pedido.
import { SeletorCanal } from "@/components/admin/mesaviva/seletor-canal";
import { codigoPedido } from "@/lib/pedidos/codigo";
import { Fragment, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import { Download, Printer, SlidersHorizontal } from "lucide-react";
import { AppShell } from "@/components/admin/mesaviva/app-shell";
import { COR_SITUACAO, EmptyState, PageHeader, Panel, SearchBox } from "@/components/admin/mesaviva/shared";
import { OrigemBadge } from "@/components/admin/mesaviva/origem-badge";
import { Button } from "@/components/ui/shadcn/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/shadcn/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/shadcn/table";
import { imprimirComanda } from "@/lib/impressao/comanda";
import { formatHora, formatMoney, formatNomeItemPedido } from "@/lib/format";
import type { PedidoAdmin, StatusPedido } from "@/lib/types";
import { DetalhePedidoCorpo, metodoLabel, painelLateral, Recolhido, SeloStatus, situacaoDoPedido } from "../pedido-comum";
import { cn } from "@/lib/cn";
import { combinaBusca } from "@/lib/pedidos/quadro";
import { modalidade } from "@/lib/pedidos/expedicao";
import { rotuloStatusPedido } from "@/lib/entrega/pedido";
import { nomeOrigem, origemExibida } from "@/lib/integracoes/origens";
import { opcoesFiltroConta, pedidoPassaNoFiltroConta, rotuloDaOrigem, textoDoRotulo, type ContaParaNome } from "@/lib/integracoes/nomes";

const fieldClass =
  "h-10 rounded-md border border-admin-input bg-admin-card px-3 text-sm text-admin-foreground outline-none focus-visible:ring-2 focus-visible:ring-admin-ring";

// America/Sao_Paulo (UTC-3 fixo): "YYYY-MM-DD" do dia do pedido, comparável
// com o valor dos <input type="date">.
function diaSP(iso: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date(iso));
}

function deslocarDias(dias: number): string {
  return diaSP(new Date(Date.now() + dias * 86_400_000).toISOString());
}

function csvCelula(v: string | number): string {
  const t = String(v);
  return /[";\r\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
}

// CSV com ";" e BOM, pra abrir direto no Excel em português.
function baixarCsv(pedidos: PedidoAdmin[], contas: ContaParaNome[]) {
  const linhas = [["Data", "Hora", "Pedido", "Origem", "Cliente", "Pagamento", "Status", "Total"]];
  for (const p of pedidos) {
    linhas.push([
      diaSP(p.criado_em).split("-").reverse().join("/"),
      formatHora(p.criado_em),
      codigoPedido(p),
      (() => {
        const r = rotuloDaOrigem(p, contas);
        return r ? textoDoRotulo(r) : nomeOrigem(origemExibida(p));
      })(),
      p.cliente_nome,
      p.pagamento_metodo ? metodoLabel[p.pagamento_metodo] : "-",
      rotuloStatusPedido(p),
      Number(p.valor_total).toFixed(2).replace(".", ","),
    ]);
  }
  const csv = "﻿" + linhas.map((l) => l.map(csvCelula).join(";")).join("\r\n");
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `pedidos-${deslocarDias(0)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

function mesSP(iso: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit" }).format(new Date(iso));
}

function labelDia(dia: string): string {
  if (dia === deslocarDias(0)) return "Hoje";
  if (dia === deslocarDias(-1)) return "Ontem";
  const [ano, mes, diaNum] = dia.split("-");
  return `${diaNum}/${mes}/${ano}`;
}

// pedidos já vêm ordenados por criado_em desc (ver getPedidosAdmin) — só
// agrupa os consecutivos do mesmo dia, sem precisar reordenar.
function agruparPorDia(pedidos: PedidoAdmin[]) {
  const grupos = new Map<string, PedidoAdmin[]>();
  for (const p of pedidos) {
    const dia = diaSP(p.criado_em);
    const lista = grupos.get(dia);
    if (lista) lista.push(p);
    else grupos.set(dia, [p]);
  }
  return [...grupos].map(([dia, pedidos]) => ({ dia, pedidos }));
}

function cabecalhoDia(g: { dia: string; pedidos: PedidoAdmin[] }): string {
  const total = g.pedidos.filter((p) => p.status !== "cancelado").reduce((s, p) => s + Number(p.valor_total), 0);
  return `${labelDia(g.dia)} · ${g.pedidos.length} pedido${g.pedidos.length === 1 ? "" : "s"} · Valor das vendas de ${formatMoney(total)}`;
}

export function HistoricoView({ nomeLoja, pedidos, contas = [] }: { nomeLoja: string; pedidos: PedidoAdmin[]; contas?: ContaParaNome[] }) {
  const { lojaSlug } = useParams<{ lojaSlug: string }>();
  const [de, setDe] = useState(() => deslocarDias(-29));
  const [ate, setAte] = useState(() => deslocarDias(0));
  const [status, setStatus] = useState<"todos" | StatusPedido>("todos");
  const [metodo, setMetodo] = useState("todos");
  const [origem, setOrigem] = useState("todas");
  // filtro por CONTA: id da conexão, nunca o texto
  const [conta, setConta] = useState("");
  const [maisFiltros, setMaisFiltros] = useState(false);
  const [busca, setBusca] = useState("");
  const [modalidadeF, setModalidade] = useState("todas");
  const [ocorrencia, setOcorrencia] = useState("todas");
  const [aberto, setAberto] = useState<PedidoAdmin | null>(null);

  const filtrados = useMemo(() => {
    return pedidos.filter((p) => {
      const dia = diaSP(p.criado_em);
      if (de && dia < de) return false;
      if (ate && dia > ate) return false;
      if (status !== "todos" && p.status !== status) return false;
      if (metodo !== "todos" && p.pagamento_metodo !== metodo) return false;
      if (origem !== "todas" && origemExibida(p) !== origem) return false;
      if (!pedidoPassaNoFiltroConta(p, conta)) return false;
      if (modalidadeF !== "todas" && modalidade(p) !== modalidadeF) return false;
      if (ocorrencia === "cancelado" && p.status !== "cancelado") return false;
      if (ocorrencia === "estoque" && !p.estoque_pendente?.length && !p.sem_cobertura?.length) return false;
      const termo = busca.trim().toLowerCase();
      if (termo && p.itens.some((i) => i.nome_produto_no_momento.toLowerCase().includes(termo))) return true;
      if (combinaBusca(p, busca)) return true;
      // também acha pelo nome da conta (o selo mostra o nome quando o canal tem 2+ contas)
      const nome = rotuloDaOrigem(p, contas)?.conta?.toLowerCase();
      return !!nome && !!busca.trim() && nome.includes(busca.trim().toLowerCase());
    });
  }, [pedidos, de, ate, status, metodo, origem, conta, busca, contas, modalidadeF, ocorrencia]);

  const opcoesConta = useMemo(
    () => opcoesFiltroConta(contas, new Set(pedidos.map((p) => p.integracao_id).filter((id): id is string => !!id))),
    [contas, pedidos],
  );
  const contaDe = (p: PedidoAdmin) => rotuloDaOrigem(p, contas)?.conta ?? null;

  const origens = useMemo(() => [...new Set(pedidos.map(origemExibida))], [pedidos]);

  const resumo = useMemo(() => {
    const validos = filtrados.filter((p) => p.status !== "cancelado");
    const receita = validos.reduce((s, p) => s + Number(p.valor_total), 0);
    const porProduto = new Map<string, { qtd: number; total: number }>();
    validos.forEach((p) =>
      p.itens.forEach((i) => {
        const nome = formatNomeItemPedido(i.nome_produto_no_momento, i.tamanho_nome);
        const atual = porProduto.get(nome) ?? { qtd: 0, total: 0 };
        porProduto.set(nome, { qtd: atual.qtd + i.quantidade, total: atual.total + i.preco_no_momento * i.quantidade });
      }),
    );
    return {
      pedidos: validos.length,
      receita,
      ticket: validos.length ? receita / validos.length : 0,
      cancelados: filtrados.length - validos.length,
      concluidos: validos.filter((p) => p.status === "retirado").length,
      topProdutos: [...porProduto.entries()].sort((a, b) => b[1].qtd - a[1].qtd).slice(0, 5),
    };
  }, [filtrados]);

  const pedidosPorCliente = useMemo(() => {
    const m = new Map<string, number>();
    pedidos.filter((p) => p.status !== "cancelado" && p.cliente_id).forEach((p) => m.set(p.cliente_id!, (m.get(p.cliente_id!) ?? 0) + 1));
    return m;
  }, [pedidos]);

  // visão geral: sempre olha pra todos os pedidos, independente do filtro
  // acima — pra responder "quantos pedidos no total" sem precisar zerar filtro.
  const geral = useMemo(() => {
    const validos = pedidos.filter((p) => p.status !== "cancelado");
    const hoje = deslocarDias(0);
    const ontem = deslocarDias(-1);
    const mesAtual = mesSP(new Date().toISOString());
    return {
      total: validos.length,
      hoje: validos.filter((p) => diaSP(p.criado_em) === hoje).length,
      ontem: validos.filter((p) => diaSP(p.criado_em) === ontem).length,
      mes: validos.filter((p) => mesSP(p.criado_em) === mesAtual).length,
    };
  }, [pedidos]);

  const grupos = useMemo(() => agruparPorDia(filtrados), [filtrados]);

  const atalhos: [string, string, string][] = [
    ["Hoje", deslocarDias(0), deslocarDias(0)],
    ["7 dias", deslocarDias(-6), deslocarDias(0)],
    ["30 dias", deslocarDias(-29), deslocarDias(0)],
    ["Tudo", "", ""],
  ];
  const seletor = `${fieldClass} h-11 w-full min-w-0 sm:h-10 lg:w-auto`;

  return (
    <AppShell lojaSlug={lojaSlug} nomeLoja={nomeLoja}>
      <div className="space-y-4">
        <PageHeader
          title="Pedidos"
          description="Histórico de pedidos"
          action={
            <Button variant="outline" className="h-11" disabled={filtrados.length === 0} onClick={() => baixarCsv(filtrados, contas)}>
              <Download className="size-4" /> Exportar CSV
            </Button>
          }
        />

        <div className="space-y-2">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:flex lg:flex-wrap lg:items-center">
            <SearchBox placeholder="Buscar pedido ou cliente" value={busca} onChange={setBusca} className="col-span-full sm:w-full lg:w-auto lg:min-w-60 lg:flex-1" />
            <Button variant="outline" className="col-span-full h-11 sm:hidden" aria-expanded={maisFiltros} onClick={() => setMaisFiltros(!maisFiltros)}>
              <SlidersHorizontal className="size-4" /> {maisFiltros ? "Esconder filtros" : "Filtros"}
            </Button>
            <div className={cn("col-span-full grid grid-cols-2 gap-2 sm:contents", !maisFiltros && "max-sm:hidden")}>
            <select aria-label="Status" value={status} onChange={(e) => setStatus(e.target.value as "todos" | StatusPedido)} className={seletor}>
              <option value="todos">Todos os status</option>
              <option value="em_preparo">Em preparo</option>
              <option value="finalizado">Aguardando retirada</option>
              <option value="retirado">Retirado</option>
              <option value="cancelado">Cancelado</option>
            </select>
            <select aria-label="Modalidade" value={modalidadeF} onChange={(e) => setModalidade(e.target.value)} className={seletor}>
              <option value="todas">Modalidade</option>
              <option value="retirada">Retirada</option>
              <option value="propria">Entrega própria</option>
              <option value="marketplace">Entrega do marketplace</option>
            </select>
            <select aria-label="Ocorrência" value={ocorrencia} onChange={(e) => setOcorrencia(e.target.value)} className={seletor}>
              <option value="todas">Ocorrência</option>
              <option value="cancelado">Cancelados</option>
              <option value="estoque">Pendência de estoque</option>
            </select>
            <select aria-label="Pagamento" value={metodo} onChange={(e) => setMetodo(e.target.value)} className={seletor}>
              <option value="todos">Pagamento</option>
              <option value="pix">Pix</option>
              <option value="debito">Débito</option>
              <option value="credito">Crédito</option>
            </select>
            <SeletorCanal
              rotulo="Origem"
              className="w-full max-sm:col-span-full lg:w-44"
              value={origem}
              onChange={setOrigem}
              opcoes={[{ valor: "todas", rotulo: "Todas as origens" }, ...origens.map((o) => ({ valor: o, rotulo: nomeOrigem(o), origem: o }))]}
            />
            {opcoesConta.length > 1 && (
              <select aria-label="Conta" value={conta} onChange={(e) => setConta(e.target.value)} className={cn(seletor, "col-span-full")}>
                <option value="">Todas as contas</option>
                {[...new Set(opcoesConta.filter((o) => o.grupo).map((o) => o.grupo as string))].map((grupo) => (
                  <optgroup key={grupo} label={grupo}>
                    {opcoesConta.filter((o) => o.grupo === grupo).map((o) => (
                      <option key={o.valor} value={o.valor}>
                        {o.rotulo}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
            )}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex w-full gap-1 rounded-lg bg-admin-muted p-1 sm:w-auto" role="group" aria-label="Período">
              {atalhos.map(([rotulo, inicio, fim]) => (
                <button
                  key={rotulo}
                  type="button"
                  aria-pressed={de === inicio && ate === fim}
                  onClick={() => {
                    setDe(inicio);
                    setAte(fim);
                  }}
                  className={cn(
                    "min-h-9 flex-1 whitespace-nowrap rounded-md px-3 text-sm font-bold max-sm:min-h-11",
                    de === inicio && ate === fim ? "bg-navy-2 text-white" : "text-admin-muted-foreground hover:text-admin-foreground",
                  )}
                >
                  {rotulo}
                </button>
              ))}
            </div>
            <div className="grid w-full grid-cols-2 gap-2 sm:w-auto">
              <input type="date" aria-label="De" value={de} onChange={(e) => setDe(e.target.value)} className={seletor} />
              <input type="date" aria-label="Até" value={ate} onChange={(e) => setAte(e.target.value)} className={seletor} />
            </div>
          </div>
        </div>

        <div className="space-y-2">
          <dl className="grid grid-cols-2 gap-2 lg:grid-cols-4 lg:gap-4">
            {[
              { rotulo: "Pedidos", valor: resumo.pedidos, detalhe: "sem cancelados", cor: "" },
              { rotulo: "Concluídos", valor: resumo.concluidos, detalhe: "no filtro", cor: COR_SITUACAO.pronto },
              { rotulo: "Cancelados", valor: resumo.cancelados, detalhe: "no filtro", cor: resumo.cancelados ? COR_SITUACAO.erro : "" },
              { rotulo: "Receita", valor: formatMoney(resumo.receita), detalhe: `ticket ${formatMoney(resumo.ticket)}`, cor: "" },
            ].map((i) => (
              <div key={i.rotulo} className="min-w-0 rounded-mv border border-admin-border bg-admin-card p-3 shadow-(--mv-sombra) lg:p-4">
                <dt className="text-[13px] font-semibold text-admin-muted-foreground">{i.rotulo}</dt>
                <dd className={cn("my-1 break-words text-2xl font-extrabold tabular-nums lg:text-[1.7rem]", i.cor)}>{i.valor}</dd>
                <dd className="text-xs text-admin-muted-foreground">{i.detalhe}</dd>
              </div>
            ))}
          </dl>
          <p className="text-xs text-admin-muted-foreground">
            Sem cancelados: {geral.total} desde sempre, {geral.hoje} hoje, {geral.ontem} ontem, {geral.mes} neste mês.
          </p>
        </div>

        {filtrados.length === 0 ? (
          <Panel>
            <EmptyState illustration="clipboard" title="Nenhum pedido" description="Ajuste os filtros para ver outros pedidos." />
          </Panel>
        ) : (
          <>
            <Panel className="hidden overflow-x-auto p-4 lg:block">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Pedido</TableHead>
                    <TableHead>Cliente</TableHead>
                    <TableHead>Canal</TableHead>
                    <TableHead>Data</TableHead>
                    <TableHead>Pagamento</TableHead>
                    <TableHead>Total</TableHead>
                    <TableHead>Status</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {grupos.map((g) => (
                    <Fragment key={g.dia}>
                      <TableRow className="hover:bg-transparent">
                        <TableCell colSpan={7} className="pb-1.5 pt-4 text-xs font-bold text-admin-muted-foreground">
                          {cabecalhoDia(g)}
                        </TableCell>
                      </TableRow>
                      {g.pedidos.map((p) => (
                        <TableRow key={p.id} className="cursor-pointer" onClick={() => setAberto(p)}>
                          <TableCell>
                            <button type="button" className="min-h-9 whitespace-nowrap font-bold underline-offset-4 hover:underline">
                              {codigoPedido(p)}
                            </button>
                          </TableCell>
                          <TableCell>{p.cliente_nome}</TableCell>
                          <TableCell>
                            <OrigemBadge origem={origemExibida(p)} conta={contaDe(p)} />
                          </TableCell>
                          <TableCell>{formatHora(p.criado_em)}</TableCell>
                          <TableCell>{p.pagamento_metodo ? metodoLabel[p.pagamento_metodo] : "-"}</TableCell>
                          <TableCell className="whitespace-nowrap">{formatMoney(p.valor_total)}</TableCell>
                          <TableCell>
                            <SeloStatus pedido={p} />
                          </TableCell>
                        </TableRow>
                      ))}
                    </Fragment>
                  ))}
                </TableBody>
              </Table>
            </Panel>

            <div className="space-y-4 lg:hidden">
              {grupos.map((g) => (
                <section key={g.dia} className="space-y-2">
                  <h2 className="text-xs font-bold text-admin-muted-foreground">{cabecalhoDia(g)}</h2>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {g.pedidos.map((p) => (
                      <button key={p.id} type="button" onClick={() => setAberto(p)} className="block w-full min-w-0 rounded-lg border border-admin-border bg-admin-card px-3 py-2 text-left">
                        {[
                          ["Pedido", <b key="v" className="tabular-nums">{codigoPedido(p)}</b>],
                          ["Cliente", p.cliente_nome],
                          ["Canal", <OrigemBadge key="v" origem={origemExibida(p)} conta={contaDe(p)} />],
                          ["Data", formatHora(p.criado_em)],
                          ["Pagamento", p.pagamento_metodo ? metodoLabel[p.pagamento_metodo] : "-"],
                          ["Total", <b key="v" className="tabular-nums">{formatMoney(p.valor_total)}</b>],
                          ["Status", <SeloStatus key="v" pedido={p} />],
                        ].map(([rotulo, valor], i) => (
                          <span key={i} className={cn("flex items-center justify-between gap-3 py-1 text-sm", i === 0 && "mb-1 border-b border-admin-border pb-2")}>
                            <span className="text-xs text-admin-muted-foreground">{rotulo}</span>
                            <span className="min-w-0 truncate text-right">{valor}</span>
                          </span>
                        ))}
                      </button>
                    ))}
                  </div>
                </section>
              ))}
            </div>
          </>
        )}

        {resumo.topProdutos.length > 0 && (
          <Recolhido titulo="Mais vendidos no filtro">
            <ol className="divide-y divide-admin-border">
              {resumo.topProdutos.map(([nome, v], idx) => (
                <li key={nome} className="flex items-center gap-3 py-2">
                  <b className="w-5 text-admin-muted-foreground">{idx + 1}</b>
                  <span className="min-w-0 flex-1 truncate font-semibold">{nome}</span>
                  <span className="text-right">
                    <b>{v.qtd}x</b>
                    <span className="block text-xs text-admin-muted-foreground">{formatMoney(v.total)}</span>
                  </span>
                </li>
              ))}
            </ol>
          </Recolhido>
        )}
      </div>

      <Dialog open={!!aberto} onOpenChange={(v) => !v && setAberto(null)}>
        {aberto && (
          <DialogContent className={cn(painelLateral, "flex flex-col gap-0 overflow-hidden p-0 max-sm:pb-0")}>
            <DialogHeader className="border-b border-admin-border p-4 pr-14 text-left sm:px-5 sm:pr-14">
              <div className="flex flex-wrap items-center gap-2">
                <OrigemBadge origem={origemExibida(aberto)} conta={contaDe(aberto)} altura={22} />
                <SeloStatus pedido={aberto} />
              </div>
              <DialogTitle className="text-2xl font-extrabold">
                <span className={cn("tabular-nums", COR_SITUACAO[situacaoDoPedido(aberto)])}>{codigoPedido(aberto)}</span> {aberto.cliente_nome}
              </DialogTitle>
              <DialogDescription className="sr-only">Detalhes do pedido</DialogDescription>
            </DialogHeader>
            <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-5">
              <DetalhePedidoCorpo pedido={aberto} totalPedidosDoCliente={aberto.cliente_id ? pedidosPorCliente.get(aberto.cliente_id) : undefined} />
            </div>
            <div className="border-t border-admin-border p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-5">
              <Button variant="outline" className="h-11" onClick={() => imprimirComanda(aberto, nomeLoja)}>
                <Printer /> Imprimir comanda
              </Button>
            </div>
          </DialogContent>
        )}
      </Dialog>
    </AppShell>
  );
}
