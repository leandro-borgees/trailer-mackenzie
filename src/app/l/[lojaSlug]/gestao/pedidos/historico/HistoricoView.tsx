"use client";

// "Pedidos Históricos": visão analítica de todos os pedidos pagos (inclui
// cancelados), com filtros e detalhe de cada pedido.
import { useMemo, useState } from "react";
import { useParams } from "next/navigation";
import { Ban, Banknote, ReceiptText, ShoppingBag } from "lucide-react";
import { AppShell } from "@/components/admin/mesaviva/app-shell";
import { EmptyState, KpiCard, PageHeader, Panel, PanelHeader, SearchBox, StatusBadge } from "@/components/admin/mesaviva/shared";
import { Button } from "@/components/ui/shadcn/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/shadcn/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/shadcn/table";
import { imprimirComanda } from "@/lib/impressao/comanda";
import { formatDataHora, formatMoney, formatNomeItemPedido } from "@/lib/format";
import type { PedidoAdmin, StatusPedido } from "@/lib/types";
import { DetalhePedidoCorpo, metodoLabel, statusLabel } from "../pedido-comum";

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

export function HistoricoView({ nomeLoja, pedidos }: { nomeLoja: string; pedidos: PedidoAdmin[] }) {
  const { lojaSlug } = useParams<{ lojaSlug: string }>();
  const [de, setDe] = useState(() => deslocarDias(-29));
  const [ate, setAte] = useState(() => deslocarDias(0));
  const [status, setStatus] = useState<"todos" | StatusPedido>("todos");
  const [metodo, setMetodo] = useState("todos");
  const [busca, setBusca] = useState("");
  const [aberto, setAberto] = useState<PedidoAdmin | null>(null);

  const filtrados = useMemo(() => {
    const q = busca.trim().toLowerCase();
    return pedidos.filter((p) => {
      const dia = diaSP(p.criado_em);
      if (de && dia < de) return false;
      if (ate && dia > ate) return false;
      if (status !== "todos" && p.status !== status) return false;
      if (metodo !== "todos" && p.pagamento_metodo !== metodo) return false;
      return !q || p.cliente_nome.toLowerCase().includes(q) || p.id.toLowerCase().includes(q);
    });
  }, [pedidos, de, ate, status, metodo, busca]);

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
    pedidos.filter((p) => p.status !== "cancelado").forEach((p) => m.set(p.cliente_id, (m.get(p.cliente_id) ?? 0) + 1));
    return m;
  }, [pedidos]);

  return (
    <AppShell lojaSlug={lojaSlug} nomeLoja={nomeLoja}>
      <div className="space-y-6">
        <PageHeader title="Pedidos Históricos" description="Todos os pedidos pagos, com filtros e detalhes." />

        <Panel className="p-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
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
            <div className="grid gap-1 text-xs font-semibold text-admin-muted-foreground">
              Busca
              <SearchBox placeholder="Pedido ou cliente" value={busca} onChange={setBusca} />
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
            <PanelHeader title="Pedidos" description={`${filtrados.length} no filtro`} />
            {filtrados.length === 0 ? (
              <EmptyState title="Nenhum pedido" description="Ajuste os filtros para ver outros pedidos." />
            ) : (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Pedido</TableHead>
                      <TableHead>Data</TableHead>
                      <TableHead>Cliente</TableHead>
                      <TableHead>Pagamento</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead className="text-right">Total</TableHead>
                      <TableHead className="text-right">Detalhes</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filtrados.map((p) => (
                      <TableRow key={p.id} className="cursor-pointer" onClick={() => setAberto(p)}>
                        <TableCell className="font-bold">#{p.id.slice(0, 8)}</TableCell>
                        <TableCell>{formatDataHora(p.criado_em)}</TableCell>
                        <TableCell>{p.cliente_nome}</TableCell>
                        <TableCell>{p.pagamento_metodo ? metodoLabel[p.pagamento_metodo] : "-"}</TableCell>
                        <TableCell>
                          <StatusBadge status={statusLabel[p.status]} />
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
                  </TableBody>
                </Table>
              </div>
            )}
          </Panel>

          <Panel>
            <PanelHeader title="Mais vendidos" description="No filtro atual" />
            {resumo.topProdutos.length === 0 ? (
              <EmptyState title="Sem vendas" description="Nenhum item vendido no filtro." />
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
          <DialogContent className="max-h-[92vh] max-w-2xl overflow-y-auto">
            <DialogHeader className="text-left">
              <DialogTitle className="text-2xl font-extrabold">Pedido #{aberto.id.slice(0, 8)}</DialogTitle>
              <DialogDescription>Recebido em {formatDataHora(aberto.criado_em)}</DialogDescription>
            </DialogHeader>
            <DetalhePedidoCorpo pedido={aberto} totalPedidosDoCliente={pedidosPorCliente.get(aberto.cliente_id)} />
            <Button variant="outline" className="h-11" onClick={() => imprimirComanda(aberto, nomeLoja)}>
              Imprimir comanda
            </Button>
          </DialogContent>
        )}
      </Dialog>
    </AppShell>
  );
}
