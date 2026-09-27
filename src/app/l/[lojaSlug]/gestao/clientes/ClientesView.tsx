"use client";

import { useMemo, useState, type FormEvent } from "react";
import { CalendarDays, HeartHandshake, Trash2, UserPlus, Users } from "lucide-react";
import { useParams } from "next/navigation";
import { AppShell } from "@/components/admin/mesaviva/app-shell";
import { AvatarName, EmptyState, KpiCard, PageHeader, Panel, SearchBox, Segmented, StatusBadge } from "@/components/admin/mesaviva/shared";
import { Button } from "@/components/ui/shadcn/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/shadcn/dialog";
import { Input } from "@/components/ui/shadcn/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/shadcn/table";
import { useToast } from "@/components/ui/toast/toast-context";
import { formatMoney } from "@/lib/format";
import { cn } from "@/lib/cn";
import type { ClienteAdmin } from "@/lib/data/clientes-admin";
import { statusCliente } from "@/lib/data/clientes-status";
import type { ClienteManual } from "@/lib/data/clientes-manuais";
import { inserirClienteManualSupabase, removerClienteManualSupabase } from "@/lib/data/clientes-manuais-client";

type Cliente = ClienteAdmin & { nome: string; celular: string };
type Status = "Ativo" | "Novo" | "Inativo" | "Cadastrado";

// Linha da tabela: cliente que já pediu (vem de clientes_loja) ou cadastro
// feito à mão pelo lojista (clientes_manuais, ainda sem pedido).
type Linha =
  | { tipo: "pedido"; chave: string; nome: string; celular: string; status: Status; cliente: Cliente }
  | { tipo: "manual"; chave: string; nome: string; celular: string; status: Status; manual: ClienteManual };

const fieldClass =
  "w-full rounded-md border border-admin-input bg-admin-card px-3 py-2 text-sm text-admin-foreground placeholder:text-admin-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-admin-ring";

function iniciaisDe(nome: string) {
  const partes = nome.trim().split(/\s+/);
  return ((partes[0]?.[0] ?? "") + (partes[1]?.[0] ?? "")).toUpperCase() || "?";
}

const dataBR = (iso: string) => new Date(iso).toLocaleDateString("pt-BR");

export function ClientesView({
  lojaId,
  nomeLoja,
  clientes,
  manuaisIniciais,
}: {
  lojaId: string;
  nomeLoja: string;
  clientes: Cliente[];
  manuaisIniciais: ClienteManual[];
}) {
  const { lojaSlug } = useParams<{ lojaSlug: string }>();
  const { mostrarToast } = useToast();
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("Todos");
  const [selecionado, setSelecionado] = useState<Linha | null>(null);
  const [manuais, setManuais] = useState(manuaisIniciais);
  const [cadastrando, setCadastrando] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [nome, setNome] = useState("");
  const [celular, setCelular] = useState("");
  const [email, setEmail] = useState("");
  const [observacoes, setObservacoes] = useState("");

  const linhas = useMemo<Linha[]>(
    () => [
      ...clientes.map<Linha>((c) => ({ tipo: "pedido", chave: c.cliente_id, nome: c.nome, celular: c.celular, status: statusCliente(c), cliente: c })),
      ...manuais.map<Linha>((m) => ({ tipo: "manual", chave: m.id, nome: m.nome, celular: m.celular ?? "", status: "Cadastrado", manual: m })),
    ],
    [clientes, manuais],
  );

  const visiveis = useMemo(() => {
    const q = query.trim().toLowerCase();
    return linhas.filter(
      (l) => (filter === "Todos" || l.status === filter) && (!q || l.nome.toLowerCase().includes(q) || l.celular.includes(q)),
    );
  }, [linhas, query, filter]);

  const conta = (s: Status) => linhas.filter((l) => l.status === s).length;

  async function cadastrar(e: FormEvent) {
    e.preventDefault();
    if (!nome.trim()) return;
    setSalvando(true);
    try {
      const novo = await inserirClienteManualSupabase(lojaId, { nome, celular, email, observacoes });
      setManuais((atual) => [novo, ...atual]);
      setNome("");
      setCelular("");
      setEmail("");
      setObservacoes("");
      setCadastrando(false);
      mostrarToast("Cliente cadastrado!");
    } catch (err) {
      console.error(err);
      mostrarToast("Não deu pra cadastrar o cliente. Tente de novo.", "erro");
    } finally {
      setSalvando(false);
    }
  }

  async function remover(m: ClienteManual) {
    const anterior = manuais;
    setManuais((atual) => atual.filter((x) => x.id !== m.id));
    setSelecionado(null);
    try {
      await removerClienteManualSupabase(m.id);
      mostrarToast("Cliente removido");
    } catch (err) {
      setManuais(anterior);
      console.error(err);
      mostrarToast("Não deu pra remover o cliente. Tente de novo.", "erro");
    }
  }

  return (
    <AppShell lojaSlug={lojaSlug} nomeLoja={nomeLoja}>
      <div className="space-y-6">
        <PageHeader
          title="Clientes"
          description="Clientes cadastrados e quem já pediu na sua loja."
          action={
            <Button className="h-11" onClick={() => setCadastrando(true)}>
              <UserPlus /> Cadastrar cliente
            </Button>
          }
        />

        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <KpiCard label="Total de clientes" value={String(linhas.length)} caption="cadastrados e que já pediram" icon={<Users />} />
          <KpiCard label="Novos" value={String(conta("Novo"))} caption="primeiro pedido há até 7 dias" icon={<UserPlus />} />
          <KpiCard label="Ativos" value={String(conta("Ativo"))} caption="pediram nos últimos 30 dias" icon={<HeartHandshake />} />
          <KpiCard label="Inativos" value={String(conta("Inativo"))} caption="sem pedido há mais de 30 dias" icon={<CalendarDays />} />
        </div>

        <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
          <Segmented items={["Todos", "Ativo", "Novo", "Inativo", "Cadastrado"]} value={filter} onChange={setFilter} />
          <SearchBox placeholder="Buscar por nome ou celular" value={query} onChange={setQuery} />
        </div>

        <Panel>
          {visiveis.length === 0 ? (
            <EmptyState
              title="Nenhum cliente encontrado"
              description={linhas.length === 0 ? "Cadastre um cliente ou espere o primeiro pedido pago." : "Ajuste a busca ou o filtro."}
            />
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="pl-5">Cliente</TableHead>
                    <TableHead>Contato</TableHead>
                    <TableHead>Pedidos</TableHead>
                    <TableHead>Total gasto</TableHead>
                    <TableHead>Último pedido</TableHead>
                    <TableHead className="pr-5">Status</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {visiveis.map((l) => (
                    <TableRow key={l.chave} className="cursor-pointer" onClick={() => setSelecionado(l)}>
                      <TableCell className="pl-5">
                        <AvatarName initials={iniciaisDe(l.nome)} name={l.nome} />
                      </TableCell>
                      <TableCell className="text-admin-muted-foreground">{l.celular || "-"}</TableCell>
                      <TableCell className="font-semibold">{l.tipo === "pedido" ? l.cliente.pedidos : 0}</TableCell>
                      <TableCell className="font-semibold">{formatMoney(l.tipo === "pedido" ? l.cliente.total_gasto : 0)}</TableCell>
                      <TableCell>{l.tipo === "pedido" ? dataBR(l.cliente.ultimo_pedido_em) : "-"}</TableCell>
                      <TableCell className="pr-5">
                        <StatusBadge status={l.status} />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </Panel>
      </div>

      <Dialog open={!!selecionado} onOpenChange={(v) => !v && setSelecionado(null)}>
        {selecionado && (
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle>Perfil do cliente</DialogTitle>
              <DialogDescription>
                {selecionado.tipo === "pedido" ? "Resumo da relação desse cliente com a loja." : "Cliente cadastrado por você, ainda sem pedidos."}
              </DialogDescription>
            </DialogHeader>
            <Panel className="p-5">
              <AvatarName initials={iniciaisDe(selecionado.nome)} name={selecionado.nome} detail={selecionado.celular || undefined} />
              <div className="mt-5 space-y-3 text-sm">
                {selecionado.tipo === "pedido" ? (
                  <>
                    <Metric label="Total gasto" value={formatMoney(selecionado.cliente.total_gasto)} />
                    <Metric label="Pedidos" value={String(selecionado.cliente.pedidos)} />
                    <Metric label="Ticket médio" value={formatMoney(selecionado.cliente.total_gasto / selecionado.cliente.pedidos)} />
                    <Metric label="Primeiro pedido" value={dataBR(selecionado.cliente.primeiro_pedido_em)} />
                    <Metric label="Último pedido" value={dataBR(selecionado.cliente.ultimo_pedido_em)} />
                  </>
                ) : (
                  <>
                    <Metric label="E-mail" value={selecionado.manual.email ?? "-"} />
                    <Metric label="Cadastrado em" value={dataBR(selecionado.manual.criado_em)} />
                    <Metric label="Observações" value={selecionado.manual.observacoes ?? "-"} />
                  </>
                )}
              </div>
            </Panel>
            {selecionado.tipo === "manual" && (
              <DialogFooter>
                <Button variant="outline" className="h-11 text-admin-destructive" onClick={() => remover(selecionado.manual)}>
                  <Trash2 /> Remover cliente
                </Button>
              </DialogFooter>
            )}
          </DialogContent>
        )}
      </Dialog>

      <Dialog open={cadastrando} onOpenChange={setCadastrando}>
        <DialogContent className="max-w-md">
          <DialogHeader className="text-left">
            <DialogTitle>Cadastrar cliente</DialogTitle>
            <DialogDescription>Para clientes do balcão, telefone ou indicação. Só o nome é obrigatório.</DialogDescription>
          </DialogHeader>
          <form onSubmit={cadastrar} className="grid gap-4">
            <div>
              <label htmlFor="cli-nome" className="mb-1.5 block text-xs font-bold text-admin-muted-foreground">
                Nome
              </label>
              <Input id="cli-nome" value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Nome do cliente" autoFocus />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="cli-celular" className="mb-1.5 block text-xs font-bold text-admin-muted-foreground">
                  Celular
                </label>
                <Input id="cli-celular" type="tel" value={celular} onChange={(e) => setCelular(e.target.value)} placeholder="(11) 99999-9999" />
              </div>
              <div>
                <label htmlFor="cli-email" className="mb-1.5 block text-xs font-bold text-admin-muted-foreground">
                  E-mail
                </label>
                <Input id="cli-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="opcional" />
              </div>
            </div>
            <div>
              <label htmlFor="cli-obs" className="mb-1.5 block text-xs font-bold text-admin-muted-foreground">
                Observações
              </label>
              <textarea id="cli-obs" value={observacoes} onChange={(e) => setObservacoes(e.target.value)} rows={2} className={cn(fieldClass, "resize-none")} />
            </div>
            <DialogFooter className="gap-2">
              <Button type="button" variant="outline" className="h-11" onClick={() => setCadastrando(false)}>
                Cancelar
              </Button>
              <Button type="submit" className="h-11" disabled={salvando || !nome.trim()}>
                {salvando ? "Salvando..." : "Cadastrar"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </AppShell>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-4 border-b border-admin-border pb-2 last:border-0">
      <span className="text-admin-muted-foreground">{label}</span>
      <b className="text-right">{value}</b>
    </div>
  );
}
