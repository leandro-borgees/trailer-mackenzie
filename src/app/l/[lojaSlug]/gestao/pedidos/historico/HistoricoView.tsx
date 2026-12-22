"use client";

// "Pedidos Históricos": visão analítica de todos os pedidos pagos (inclui
// cancelados), com filtros e detalhe de cada pedido.
import { codigoPedido } from "@/lib/pedidos/codigo";
import { Fragment, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import { Ban, Banknote, CalendarDays, Download, ReceiptText, ShoppingBag } from "lucide-react";
import { AppShell } from "@/components/admin/mesaviva/app-shell";
import { EmptyState, KpiCard, PageHeader, Panel, PanelHeader, SearchBox, StatusBadge } from "@/components/admin/mesaviva/shared";
import { OrigemBadge } from "@/components/admin/mesaviva/origem-badge";
import { Button } from "@/components/ui/shadcn/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/shadcn/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/shadcn/table";
import { imprimirComanda } from "@/lib/impressao/comanda";
import { formatDataHora, formatHora, formatMoney, formatNomeItemPedido } from "@/lib/format";
import type { PedidoAdmin, StatusPedido } from "@/lib/types";
import { DetalhePedidoCorpo, metodoLabel, painelLateral } from "../pedido-comum";
import { combinaBusca } from "@/lib/pedidos/quadro";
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
  const grupos: { dia: string; pedidos: PedidoAdmin[] }[] = [];
  for (const p of pedidos) {
    const dia = diaSP(p.criado_em);
    const atual = grupos[grupos.length - 1];
    if (atual?.dia === dia) atual.pedidos.push(p);
    else grupos.push({ dia, pedidos: [p] });
  }
  return grupos;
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
  const [busca, setBusca] = useState("");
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
      if (combinaBusca(p, busca)) return true;
      // também acha pelo nome da conta (o selo mostra o nome quando o canal tem 2+ contas)
      const nome = rotuloDaOrigem(p, contas)?.conta?.toLowerCase();
      return !!nome && !!busca.trim() && nome.includes(busca.trim().toLowerCase());
    });
  }, [pedidos, de, ate, status, metodo, origem, conta, busca, contas]);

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

  return (
    <AppShell lojaSlug={lojaSlug} nomeLoja={nomeLoja}>
      <div className="space-y-6">
        <PageHeader title="Pedidos Históricos" description="Todos os pedidos pagos, com filtros e detalhes." />

        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <KpiCard label="Total de pedidos" value={String(geral.total)} caption="desde sempre, sem cancelados" icon={<ShoppingBag />} />
          <KpiCard label="Hoje" value={String(geral.hoje)} caption="pedidos de hoje" icon={<CalendarDays />} />
          <KpiCard label="Ontem" value={String(geral.ontem)} caption="pedidos de ontem" icon={<CalendarDays />} />
          <KpiCard label="Este mês" value={String(geral.mes)} caption="no mês atual" icon={<CalendarDays />} />
        </div>

        <Panel className="p-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
            <label className="grid gap-1 text-xs font-semibold text-admin-muted-foreground">
              De
              <input type="date" value={de} onChange={(e) => setDe(e.target.value)} className={fieldClass} />
            </label>
            <label className="grid gap-1 text-xs font-semibold text-admin-muted-foreground">
              Até
              <input type="date" value={ate} onChange={(e) => setAte(e.target.value)} className={fieldClass} />
            </label>
            <label className="grid gap-1 text-xs font-semibold text-admin-muted-foreground">
              Status
              <select value={status} onChange={(e) => setStatus(e.target.value as "todos" | StatusPedido)} className={fieldClass}>
                <option value="todos">Todos</option>
                <option value="em_preparo">Em preparo</option>
                <option value="finalizado">Aguardando retirada</option>
                <option value="retirado">Retirado</option>
                <option value="cancelado">Cancelado</option>
              </select>
            </label>
            <label className="grid gap-1 text-xs font-semibold text-admin-muted-foreground">
              Pagamento
              <select value={metodo} onChange={(e) => setMetodo(e.target.value)} className={fieldClass}>
                <option value="todos">Todos</option>
                <option value="pix">Pix</option>
                <option value="debito">Débito</option>
                <option value="credito">Crédito</option>
              </select>
            </label>
            <label className="grid gap-1 text-xs font-semibold text-admin-muted-foreground">
              Origem
              <select value={origem} onChange={(e) => setOrigem(e.target.value)} className={fieldClass}>
                <option value="todas">Todas</option>
                {origens.map((o) => (
                  <option key={o} value={o}>
                    {nomeOrigem(o)}
                  </option>
                ))}
              </select>
            </label>
            {opcoesConta.length > 1 && (
              <label className="grid gap-1 text-xs font-semibold text-admin-muted-foreground">
                Conta
                <select value={conta} onChange={(e) => setConta(e.target.value)} className={fieldClass}>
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
              </label>
            )}
            <div className="grid min-w-0 gap-1 text-xs font-semibold text-admin-muted-foreground">
              Busca
              <SearchBox placeholder="Pedido, código ou cliente" value={busca} onChange={setBusca} className="sm:w-full" />
            </div>
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            {(
              [
                ["Hoje", 0],
                ["7 dias", -6],
                ["30 dias", -29],
              ] as [string, number][]
            ).map(([label, dias]) => (
              <Button
                key={label}
                variant="outline"
                size="sm"
                onClick={() => {
                  setDe(deslocarDias(dias));
                  setAte(deslocarDias(0));
                }}
              >
                {label}
              </Button>
            ))}
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setDe("");
                setAte("");
              }}
            >
              Todo o período
            </Button>
          </div>
        </Panel>

        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <KpiCard label="Pedidos" value={String(resumo.pedidos)} caption="sem contar cancelados" icon={<ShoppingBag />} />
          <KpiCard label="Receita" value={formatMoney(resumo.receita)} caption="no filtro" icon={<Banknote />} />
          <KpiCard label="Ticket médio" value={formatMoney(resumo.ticket)} caption="por pedido" icon={<ReceiptText />} />
          <KpiCard label="Cancelados" value={String(resumo.cancelados)} caption="no filtro" icon={<Ban />} />
        </div>

        <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_320px]">
          <Panel>
            <PanelHeader
              eyebrow="Histórico" title="Pedidos"
              description={`${filtrados.length} no filtro`}
              action={
                <Button variant="outline" size="sm" disabled={filtrados.length === 0} onClick={() => baixarCsv(filtrados, contas)}>
                  <Download className="size-4" /> Exportar CSV
                </Button>
              }
            />
            {filtrados.length === 0 ? (
              <EmptyState illustration="clipboard" title="Nenhum pedido" description="Ajuste os filtros para ver outros pedidos." />
            ) : (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Horário</TableHead>
                      <TableHead>Pedido</TableHead>
                      <TableHead>Origem</TableHead>
                      <TableHead>Cliente</TableHead>
                      <TableHead>Pagamento</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead className="text-right">Total</TableHead>
                      <TableHead className="text-right">Detalhes</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {grupos.map((g) => {
                      const validosDoDia = g.pedidos.filter((p) => p.status !== "cancelado");
                      const totalDoDia = validosDoDia.reduce((s, p) => s + Number(p.valor_total), 0);
                      return (
                        <Fragment key={g.dia}>
                          <TableRow className="bg-admin-muted hover:bg-admin-muted">
                            <TableCell colSpan={8} className="py-2 text-xs font-bold text-admin-muted-foreground">
                              {labelDia(g.dia)} · {g.pedidos.length} pedido{g.pedidos.length === 1 ? "" : "s"} · Valor das vendas de {formatMoney(totalDoDia)}
                            </TableCell>
                          </TableRow>
                          {g.pedidos.map((p) => (
                            <TableRow key={p.id} className="cursor-pointer" onClick={() => setAberto(p)}>
                              <TableCell>{formatHora(p.criado_em)}</TableCell>
                              <TableCell className="font-bold">{codigoPedido(p)}</TableCell>
                              <TableCell>
                                <OrigemBadge origem={origemExibida(p)} conta={contaDe(p)} />
                              </TableCell>
                              <TableCell>{p.cliente_nome}</TableCell>
                              <TableCell>{p.pagamento_metodo ? metodoLabel[p.pagamento_metodo] : "-"}</TableCell>
                              <TableCell>
                                <StatusBadge status={rotuloStatusPedido(p)} />
                              </TableCell>
                              <TableCell className="text-right font-bold">{formatMoney(p.valor_total)}</TableCell>
                              <TableCell className="text-right">
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setAberto(p);
                                  }}
                                >
                                  Ver
                                </Button>
                              </TableCell>
                            </TableRow>
                          ))}
                        </Fragment>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            )}
          </Panel>

          <Panel>
            <PanelHeader eyebrow="Ranking" title="Mais vendidos" description="No filtro atual" />
            {resumo.topProdutos.length === 0 ? (
              <EmptyState illustration="chart" title="Sem vendas" description="Nenhum item vendido no filtro." />
            ) : (
              <ol className="divide-y divide-admin-border">
                {resumo.topProdutos.map(([nome, v], idx) => (
                  <li key={nome} className="flex items-center gap-3 px-5 py-3 text-sm">
                    <b className="w-5 text-admin-muted-foreground">{idx + 1}</b>
                    <span className="min-w-0 flex-1 truncate font-semibold">{nome}</span>
                    <span className="text-right">
                      <b>{v.qtd}x</b>
                      <span className="block text-xs text-admin-muted-foreground">{formatMoney(v.total)}</span>
                    </span>
                  </li>
                ))}
              </ol>
            )}
          </Panel>
        </div>
      </div>

      <Dialog open={!!aberto} onOpenChange={(v) => !v && setAberto(null)}>
        {aberto && (
          <DialogContent className={painelLateral}>
            <DialogHeader className="text-left">
              <OrigemBadge origem={origemExibida(aberto)} conta={contaDe(aberto)} altura={22} className="self-start" />
              <DialogTitle className="text-2xl font-extrabold">Pedido {codigoPedido(aberto)}</DialogTitle>
              <DialogDescription>Recebido em {formatDataHora(aberto.criado_em)}</DialogDescription>
            </DialogHeader>
            <DetalhePedidoCorpo pedido={aberto} totalPedidosDoCliente={aberto.cliente_id ? pedidosPorCliente.get(aberto.cliente_id) : undefined} />
            <Button variant="outline" className="h-11" onClick={() => imprimirComanda(aberto, nomeLoja)}>
              Imprimir comanda
            </Button>
          </DialogContent>
        )}
      </Dialog>
    </AppShell>
  );
}
