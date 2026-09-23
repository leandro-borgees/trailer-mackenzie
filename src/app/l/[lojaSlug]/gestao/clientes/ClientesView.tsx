"use client";

import { useMemo, useState } from "react";
import { CalendarDays, HeartHandshake, MoreHorizontal, TrendingUp, UserPlus, Users } from "lucide-react";
import { useParams } from "next/navigation";
import { AppShell } from "@/components/admin/mesaviva/app-shell";
import { AvatarName, EmptyState, KpiCard, PageHeader, Panel, SearchBox, Segmented, StatusBadge } from "@/components/admin/mesaviva/shared";
import { Button } from "@/components/ui/shadcn/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/shadcn/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/shadcn/table";
import { formatMoney } from "@/lib/format";
import type { ClienteAdmin } from "@/lib/data/clientes-admin";
import { statusCliente } from "@/lib/data/clientes-status";

type Cliente = ClienteAdmin & { nome: string; celular: string };

function iniciaisDe(nome: string) {
  const partes = nome.trim().split(/\s+/);
  return ((partes[0]?.[0] ?? "") + (partes[1]?.[0] ?? "")).toUpperCase() || "?";
}

export function ClientesView({ nomeLoja, clientes }: { nomeLoja: string; clientes: Cliente[] }) {
  const { lojaSlug } = useParams<{ lojaSlug: string }>();
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("Todos");
  const [selecionado, setSelecionado] = useState<Cliente | null>(null);

  const comStatus = useMemo(() => clientes.map((c) => ({ ...c, status: statusCliente(c) })), [clientes]);

  const visiveis = useMemo(
    () => comStatus.filter((c) => (filter === "Todos" || c.status === filter) && c.nome.toLowerCase().includes(query.toLowerCase())),
    [comStatus, query, filter],
  );

  const ativos = comStatus.filter((c) => c.status === "Ativo").length;
  const novos = comStatus.filter((c) => c.status === "Novo").length;
  const inativos = comStatus.filter((c) => c.status === "Inativo").length;

  return (
    <AppShell lojaSlug={lojaSlug} nomeLoja={nomeLoja}>
      <div className="space-y-6">
        <PageHeader title="Clientes" description="Entenda frequência, recorrência e valor dos seus clientes." />

        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <KpiCard label="Total de clientes" value={String(clientes.length)} caption="que já pediram" icon={<Users />} />
          <KpiCard label="Novos" value={String(novos)} caption="primeiro pedido há até 7 dias" icon={<UserPlus />} />
          <KpiCard label="Ativos" value={String(ativos)} caption="pediram nos últimos 30 dias" icon={<HeartHandshake />} />
          <KpiCard label="Inativos" value={String(inativos)} caption="sem pedido há mais de 30 dias" icon={<CalendarDays />} />
        </div>

        <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
          <Segmented items={["Todos", "Ativo", "Novo", "Inativo"]} value={filter} onChange={setFilter} />
          <SearchBox placeholder="Buscar cliente" value={query} onChange={setQuery} />
        </div>

        <Panel>
          {visiveis.length === 0 ? (
            <EmptyState title="Nenhum cliente encontrado" description={clientes.length === 0 ? "Assim que o primeiro pedido for pago, o cliente aparece aqui." : `Nada pra "${query}".`} />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="pl-5">Cliente</TableHead>
                  <TableHead>Contato</TableHead>
                  <TableHead>Pedidos</TableHead>
                  <TableHead>Total gasto</TableHead>
                  <TableHead>Último pedido</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="pr-5 text-right">Ações</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {visiveis.map((c) => (
                  <TableRow key={c.cliente_id} className="cursor-pointer" onClick={() => setSelecionado(c)}>
                    <TableCell className="pl-5">
                      <AvatarName initials={iniciaisDe(c.nome)} name={c.nome} />
                    </TableCell>
                    <TableCell className="text-admin-muted-foreground">{c.celular}</TableCell>
                    <TableCell className="font-semibold">{c.pedidos}</TableCell>
                    <TableCell className="font-semibold">{formatMoney(c.total_gasto)}</TableCell>
                    <TableCell>{new Date(c.ultimo_pedido_em).toLocaleDateString("pt-BR")}</TableCell>
                    <TableCell>
                      <StatusBadge status={c.status} />
                    </TableCell>
                    <TableCell className="pr-5 text-right">
                      <Button variant="ghost" size="icon">
                        <MoreHorizontal />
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
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle>Perfil do cliente</DialogTitle>
              <DialogDescription>Resumo da relação desse cliente com a loja.</DialogDescription>
            </DialogHeader>
            <Panel className="p-5">
              <AvatarName initials={iniciaisDe(selecionado.nome)} name={selecionado.nome} detail={selecionado.celular} />
              <div className="mt-5 space-y-3 text-sm">
                <Metric label="Total gasto" value={formatMoney(selecionado.total_gasto)} />
                <Metric label="Pedidos" value={String(selecionado.pedidos)} />
                <Metric label="Ticket médio" value={formatMoney(selecionado.total_gasto / selecionado.pedidos)} />
                <Metric label="Primeiro pedido" value={new Date(selecionado.primeiro_pedido_em).toLocaleDateString("pt-BR")} />
                <Metric label="Último pedido" value={new Date(selecionado.ultimo_pedido_em).toLocaleDateString("pt-BR")} />
              </div>
            </Panel>
          </DialogContent>
        )}
      </Dialog>
    </AppShell>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between border-b border-admin-border pb-2 last:border-0">
      <span className="text-admin-muted-foreground">{label}</span>
      <b>{value}</b>
    </div>
  );
}
