"use client";

// Visual novo (portado do protótipo Lovable "MesaViva", ver CLAUDE.md).
// Props inalteradas em relação à versão antiga: dado real via
// AdminPedidosSupabase (realtime), ou mock via AdminPedidosMock.
//
// O Lovable usava um enum de status em PT longo (Pendente/Confirmado/Em
// preparo/Pronto/Saiu para entrega/Entregue/Cancelado) que NÃO existe no
// banco. Aqui os labels visuais foram mantidos, mas as transições de botão
// chamam só os 3 status que atualizar_status_pedido aceita de verdade:
// em_preparo, finalizado, cancelado. aguardando_pagamento/recebido são
// estados iniciais só-leitura (não aparecem nesta tela: vw_pedidos_admin já
// filtra pra pedidos pagos).
import { useMemo, useState } from "react";
import { useParams } from "next/navigation";
import { Check, ChevronRight, MapPin, Printer, Wallet, X } from "lucide-react";
import { Button } from "@/components/ui/shadcn/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/shadcn/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/shadcn/table";
import { AppShell } from "@/components/admin/mesaviva/app-shell";
import { AvatarName, EmptyState, PageHeader, Panel, SearchBox, Segmented, StatusBadge } from "@/components/admin/mesaviva/shared";
import { formatDataHora, formatHora, formatMoney, formatNomeItemPedido } from "@/lib/format";
import type { PedidoAdmin, StatusPedido } from "@/lib/types";

const statusLabel: Record<StatusPedido, string> = {
  aguardando_pagamento: "Aguardando pagamento",
  recebido: "Recebido",
  em_preparo: "Em preparo",
  finalizado: "Finalizado",
  cancelado: "Cancelado",
};

const metodoLabel: Record<string, string> = { pix: "Pix", debito: "Débito", credito: "Crédito" };

const filtros = ["Todos", "Recebidos", "Em preparo", "Finalizados", "Cancelados"] as const;

function iniciaisDe(nome: string) {
  const partes = nome.trim().split(/\s+/);
  return ((partes[0]?.[0] ?? "") + (partes[1]?.[0] ?? "")).toUpperCase() || "?";
}

// Próxima ação disponível pra cada status real (a única transição que
// atualizar_status_pedido aceita a partir daquele estado).
const proximaAcao: Partial<Record<StatusPedido, { label: string; para: StatusPedido }>> = {
  recebido: { label: "Iniciar preparo", para: "em_preparo" },
  em_preparo: { label: "Marcar como pronto/finalizado", para: "finalizado" },
};

export function AdminPedidosView({
  nomeLoja,
  pedidos,
  onAvancar,
}: {
  nomeLoja: string;
  pedidos: PedidoAdmin[];
  onAvancar: (pedidoId: string, novoStatus: StatusPedido) => void;
}) {
  const { lojaSlug } = useParams<{ lojaSlug: string }>();
  const [filtro, setFiltro] = useState<(typeof filtros)[number]>("Todos");
  const [busca, setBusca] = useState("");
  const [selecionado, setSelecionado] = useState<PedidoAdmin | null>(null);

  const visiveis = useMemo(() => {
    const porStatus = pedidos.filter((p) => {
      if (filtro === "Todos") return true;
      if (filtro === "Recebidos") return p.status === "recebido";
      if (filtro === "Em preparo") return p.status === "em_preparo";
      if (filtro === "Finalizados") return p.status === "finalizado";
      if (filtro === "Cancelados") return p.status === "cancelado";
      return true;
    });
    const buscaNormalizada = busca.trim().toLowerCase();
    if (!buscaNormalizada) return porStatus;
    return porStatus.filter(
      (p) => p.cliente_nome.toLowerCase().includes(buscaNormalizada) || p.id.toLowerCase().includes(buscaNormalizada),
    );
  }, [pedidos, filtro, busca]);

  const acaoSelecionado = selecionado ? proximaAcao[selecionado.status] : undefined;

  return (
    <AppShell lojaSlug={lojaSlug} nomeLoja={nomeLoja}>
      <div className="space-y-6">
        <PageHeader title="Pedidos" description="Gerencie os pedidos pagos do food truck." />

        <div className="flex flex-col gap-3">
          <Segmented items={[...filtros]} value={filtro} onChange={(v) => setFiltro(v as typeof filtro)} />
          <SearchBox placeholder="Buscar pedido ou cliente" value={busca} onChange={setBusca} />
        </div>

        <Panel>
          {visiveis.length === 0 ? (
            <EmptyState
              title="Nenhum pedido encontrado"
              description={busca.trim() ? `Nada pra "${busca.trim()}".` : "Assim que chegar um pedido pago, ele aparece aqui."}
            />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="pl-5">Pedido</TableHead>
                  <TableHead>Cliente</TableHead>
                  <TableHead>Itens</TableHead>
                  <TableHead>Valor</TableHead>
                  <TableHead>Horário</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="pr-5 text-right">Ações</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {visiveis.map((p) => (
                  <TableRow key={p.id} className="cursor-pointer" onClick={() => setSelecionado(p)}>
                    <TableCell className="pl-5 font-bold">#{p.id.slice(0, 8)}</TableCell>
                    <TableCell>
                      <AvatarName initials={iniciaisDe(p.cliente_nome)} name={p.cliente_nome} />
                    </TableCell>
                    <TableCell className="max-w-64 truncate text-admin-muted-foreground">
                      {p.itens.map((i) => `${i.quantidade}x ${formatNomeItemPedido(i.nome_produto_no_momento, i.tamanho_nome)}`).join(", ")}
                    </TableCell>
                    <TableCell className="font-semibold">{formatMoney(p.valor_total)}</TableCell>
                    <TableCell>{formatHora(p.criado_em)}</TableCell>
                    <TableCell>
                      <StatusBadge status={statusLabel[p.status]} />
                    </TableCell>
                    <TableCell className="pr-5 text-right">
                      <Button variant="ghost" size="icon" aria-label={`Ver pedido #${p.id.slice(0, 8)}`}>
                        <ChevronRight />
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </Panel>
      </div>

      <Dialog open={!!selecionado} onOpenChange={(v) => !v && setSelecionado(null)}>
        {selecionado && (
          <DialogContent className="max-h-[92vh] max-w-2xl overflow-y-auto p-0">
            <DialogHeader className="border-b border-admin-border p-5 pr-12">
              <div className="flex flex-wrap items-center gap-2">
                <DialogTitle>Pedido #{selecionado.id.slice(0, 8)}</DialogTitle>
                <StatusBadge status={statusLabel[selecionado.status]} />
              </div>
              <DialogDescription>Recebido em {formatDataHora(selecionado.criado_em)}</DialogDescription>
            </DialogHeader>
            <div className="grid gap-5 p-5 sm:grid-cols-2">
              <div className="space-y-4">
                <div>
                  <p className="section-label mb-3 text-xs font-bold uppercase text-admin-muted-foreground">Cliente</p>
                  <AvatarName initials={iniciaisDe(selecionado.cliente_nome)} name={selecionado.cliente_nome} />
                  <div className="mt-3 flex gap-2 text-sm text-admin-muted-foreground">
                    <MapPin className="mt-0.5 size-4 shrink-0" />
                    <span>Retirada presencial no food truck</span>
                  </div>
                  {selecionado.status === "em_preparo" && selecionado.pronto_estimado_em && (
                    <p className="mt-2 text-xs font-semibold text-admin-primary">
                      Previsão informada ao cliente: pronto às {formatHora(selecionado.pronto_estimado_em)}
                    </p>
                  )}
                </div>
                <div className="rounded-md border border-admin-border p-4">
                  <p className="mb-3 text-xs font-bold uppercase text-admin-muted-foreground">Itens do pedido</p>
                  {selecionado.itens.map((i) => (
                    <div key={i.id} className="mb-2 flex justify-between text-sm">
                      <span>
                        <b>{i.quantidade}×</b> {formatNomeItemPedido(i.nome_produto_no_momento, i.tamanho_nome)}
                        {i.observacoes && <span className="block text-xs text-admin-muted-foreground">{i.observacoes}</span>}
                      </span>
                      <span>{formatMoney(i.preco_no_momento * i.quantidade)}</span>
                    </div>
                  ))}
                </div>
              </div>
              <div className="space-y-4">
                <div className="rounded-md bg-admin-muted p-4">
                  <p className="mb-3 text-xs font-bold uppercase text-admin-muted-foreground">Resumo</p>
                  <div className="mt-3 flex justify-between border-t border-admin-border pt-3 font-bold">
                    <span>Total</span>
                    <span>{formatMoney(selecionado.valor_total)}</span>
                  </div>
                  <div className="mt-3 flex items-center gap-2 text-xs text-admin-muted-foreground">
                    <Wallet className="size-4" />
                    {selecionado.pagamento_metodo ? metodoLabel[selecionado.pagamento_metodo] : selecionado.pagamento_gateway}
                  </div>
                </div>
                <div>
                  <p className="mb-3 text-xs font-bold uppercase text-admin-muted-foreground">Status</p>
                  <div className="flex gap-3 pb-3">
                    <span className="mt-1 grid size-5 place-items-center rounded-full bg-admin-success-soft text-admin-success">
                      <Check className="size-3" />
                    </span>
                    <div>
                      <p className="text-sm font-medium">{statusLabel[selecionado.status]}</p>
                      <p className="text-xs text-admin-muted-foreground">{formatDataHora(selecionado.atualizado_em)}</p>
                    </div>
                  </div>
                </div>
              </div>
            </div>
            <DialogFooter className="border-t border-admin-border bg-admin-muted/40 p-4">
              <Button variant="outline">
                <Printer /> Imprimir
              </Button>
              {selecionado.status === "recebido" && (
                <Button
                  variant="outline"
                  className="text-admin-destructive"
                  onClick={() => {
                    onAvancar(selecionado.id, "cancelado");
                    setSelecionado({ ...selecionado, status: "cancelado" });
                  }}
                >
                  <X /> Cancelar
                </Button>
              )}
              {acaoSelecionado && (
                <Button
                  onClick={() => {
                    onAvancar(selecionado.id, acaoSelecionado.para);
                    setSelecionado({ ...selecionado, status: acaoSelecionado.para });
                  }}
                >
                  {acaoSelecionado.label} <ChevronRight />
                </Button>
              )}
            </DialogFooter>
          </DialogContent>
        )}
      </Dialog>
    </AppShell>
  );
}
