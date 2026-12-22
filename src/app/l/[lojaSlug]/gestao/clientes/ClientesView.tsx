"use client";

import { useMemo, useState, type FormEvent } from "react";
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { baixarCSV } from "@/lib/csv";
import { CalendarDays, Download, HeartHandshake, MessageCircle, Pencil, ShoppingBag, Trash2, UserPlus, Users } from "lucide-react";
import { useParams } from "next/navigation";
import { AppShell } from "@/components/admin/mesaviva/app-shell";
import { ConfirmarExclusao } from "@/components/admin/mesaviva/confirmar-exclusao";
import { AvatarName, EmptyState, KpiCard, PageHeader, Panel, PanelHeader, SearchBox, Segmented, StatusBadge } from "@/components/admin/mesaviva/shared";
import { Button } from "@/components/ui/shadcn/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/shadcn/dialog";
import { Input } from "@/components/ui/shadcn/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/shadcn/table";
import { useToast } from "@/components/ui/toast/toast-context";
import { formatMoney } from "@/lib/format";
import { cn } from "@/lib/cn";
import type { ClienteAdmin } from "@/lib/data/clientes-admin";
import { statusCliente } from "@/lib/data/clientes-status";
import type { ClienteExterno } from "@/lib/data/clientes-externos";
import { nomeOrigem } from "@/lib/integracoes/origens";
import type { ClienteManual } from "@/lib/data/clientes-manuais";
import { atualizarClienteManualSupabase, inserirClienteManualSupabase, removerClienteManualSupabase } from "@/lib/data/clientes-manuais-client";

type Cliente = ClienteAdmin & { nome: string; celular: string; email: string | null };
type Status = "Ativo" | "Novo" | "Inativo" | "Cadastrado";

// Linha da tabela: cliente que já pediu pelo site (clientes_loja), cliente que veio de uma
// integração (iFood, 99Food…, via clientes_externos) ou cadastro feito à mão pelo lojista
// (clientes_manuais, ainda sem pedido).
type Linha =
  | { tipo: "pedido"; chave: string; nome: string; celular: string; status: Status; cliente: Cliente }
  | { tipo: "externo"; chave: string; nome: string; celular: string; status: Status; externo: ClienteExterno }
  | { tipo: "manual"; chave: string; nome: string; celular: string; status: Status; manual: ClienteManual };

const fieldClass =
  "w-full rounded-md border border-admin-input bg-admin-card px-3 py-2 text-sm text-admin-foreground placeholder:text-admin-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-admin-ring";

function iniciaisDe(nome: string) {
  const partes = nome.trim().split(/\s+/);
  return ((partes[0]?.[0] ?? "") + (partes[1]?.[0] ?? "")).toUpperCase() || "?";
}

// 11943141599 -> (11) 94314-1599 (o que não parece celular/fixo brasileiro fica como veio)
function formatarTelefone(celular: string): string {
  const d = celular.replace(/\D/g, "");
  if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
  if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return celular;
}

const dataBR = (iso: string) => new Date(iso).toLocaleDateString("pt-BR");

// Celular é opcional; preenchido, precisa de DDD + número (fixo com 10 dígitos ou celular com 9), com ou sem +55.
function celularValido(celular: string): boolean {
  if (!celular.trim()) return true;
  if (!/^[\d\s()+.-]+$/.test(celular)) return false;
  let d = celular.replace(/\D/g, "");
  if (d.length > 11 && d.startsWith("55")) d = d.slice(2);
  return /^[1-9]{2}(9\d{8}|[2-8]\d{7})$/.test(d);
}

// Link do WhatsApp a partir do celular cadastrado (só dígitos; sem DDI assume Brasil).
function linkWhatsapp(celular: string): string | null {
  const d = celular.replace(/\D/g, "");
  if (d.length < 10) return null;
  return `https://wa.me/${d.length <= 11 ? `55${d}` : d}`;
}

// data em que o cliente passou a existir pra loja: primeiro pedido, ou
// cadastro manual pra quem ainda não pediu.
const dataEntradaDe = (l: Linha) =>
  l.tipo === "pedido" ? l.cliente.primeiro_pedido_em : l.tipo === "externo" ? l.externo.primeiro_pedido_em : l.manual.criado_em;
const emailDe = (l: Linha) => (l.tipo === "pedido" ? l.cliente.email : l.tipo === "externo" ? null : l.manual.email);
// "proprio" = site e cadastros manuais; o resto é o id da integração (ifood, 99food…)
const origemDe = (l: Linha) => (l.tipo === "externo" ? l.externo.origem : "proprio");
const totalGastoDe = (l: Linha) => (l.tipo === "pedido" ? l.cliente.total_gasto : l.tipo === "externo" ? l.externo.total_gasto : 0);
const ultimaCompraDe = (l: Linha) => (l.tipo === "pedido" ? l.cliente.ultimo_pedido_em : l.tipo === "externo" ? l.externo.ultimo_pedido_em : null);

const diasDesde = (iso: string) => (Date.now() - new Date(iso).getTime()) / 86_400_000;

const MESES_ABREV = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

// total acumulado de clientes por mês, nos últimos 6 meses — pra mostrar
// crescimento (o mais recente já inclui todo mundo cadastrado até hoje).
function evolucaoClientes(linhas: Linha[]) {
  const agora = new Date();
  const meses = Array.from({ length: 6 }, (_, i) => {
    const d = new Date(agora.getFullYear(), agora.getMonth() - (5 - i), 1);
    return { ano: d.getFullYear(), mes: d.getMonth() };
  });
  return meses.map(({ ano, mes }, i) => {
    const fimDoMes = i === meses.length - 1 ? agora : new Date(ano, mes + 1, 1);
    const total = linhas.filter((l) => new Date(dataEntradaDe(l)) < fimDoMes).length;
    return { label: `${MESES_ABREV[mes]}/${String(ano).slice(2)}`, total };
  });
}

export function ClientesView({
  lojaId,
  nomeLoja,
  clientes,
  manuaisIniciais,
  externos,
}: {
  lojaId: string;
  nomeLoja: string;
  clientes: Cliente[];
  manuaisIniciais: ClienteManual[];
  externos: ClienteExterno[];
}) {
  const { lojaSlug } = useParams<{ lojaSlug: string }>();
  const { mostrarToast } = useToast();
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("Todos");
  const [origemFiltro, setOrigemFiltro] = useState("todas");
  const [ordem, setOrdem] = useState<"recente" | "gasto" | "nome" | "entrada">("recente");
  const [selecionado, setSelecionado] = useState<Linha | null>(null);
  const [manuais, setManuais] = useState(manuaisIniciais);
  const [cadastrando, setCadastrando] = useState(false);
  const [removendo, setRemovendo] = useState<ClienteManual | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [editandoId, setEditandoId] = useState<string | null>(null);
  const [erroForm, setErroForm] = useState<string | null>(null);
  const [nome, setNome] = useState("");
  const [celular, setCelular] = useState("");
  const [email, setEmail] = useState("");
  const [observacoes, setObservacoes] = useState("");

  const linhas = useMemo<Linha[]>(
    () => [
      ...clientes.map<Linha>((c) => ({ tipo: "pedido", chave: c.cliente_id, nome: c.nome, celular: c.celular, status: statusCliente(c), cliente: c })),
      ...externos.map<Linha>((x) => ({
        tipo: "externo",
        chave: `${x.origem}:${x.chave}`,
        nome: x.nome || `Cliente ${nomeOrigem(x.origem)}`,
        celular: "",
        status: statusCliente(x),
        externo: x,
      })),
      ...manuais.map<Linha>((m) => ({ tipo: "manual", chave: m.id, nome: m.nome, celular: m.celular ?? "", status: "Cadastrado", manual: m })),
    ],
    [clientes, manuais, externos],
  );

  // origens presentes (só aparece o seletor quando há cliente de alguma integração)
  const origens = useMemo(() => [...new Set(externos.map((x) => x.origem))], [externos]);

  const visiveis = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtradas = linhas.filter(
      (l) =>
        (filter === "Todos" || l.status === filter) &&
        (origemFiltro === "todas" || origemDe(l) === origemFiltro) &&
        (!q || l.nome.toLowerCase().includes(q) || l.celular.includes(q)),
    );
    const tempo = (iso: string | null) => (iso ? new Date(iso).getTime() : 0);
    return filtradas.sort((a, b) => {
      if (ordem === "gasto") return totalGastoDe(b) - totalGastoDe(a);
      if (ordem === "nome") return a.nome.localeCompare(b.nome, "pt-BR");
      if (ordem === "entrada") return tempo(dataEntradaDe(b)) - tempo(dataEntradaDe(a));
      return tempo(ultimaCompraDe(b)) - tempo(ultimaCompraDe(a));
    });
  }, [linhas, query, filter, origemFiltro, ordem]);

  function exportarCsv() {
    baixarCSV(`clientes-${new Date().toISOString().slice(0, 10)}.csv`, [
      ["Nome", "E-mail", "Telefone", "Origem", "Total gasto", "Última compra", "Cliente desde", "Status"],
      ...visiveis.map((l) => [
        l.nome,
        emailDe(l) ?? "",
        l.celular ? formatarTelefone(l.celular) : "",
        nomeOrigem(origemDe(l)),
        totalGastoDe(l).toFixed(2).replace(".", ","),
        ultimaCompraDe(l) ? dataBR(ultimaCompraDe(l)!) : "",
        dataBR(dataEntradaDe(l)),
        l.status,
      ]),
    ]);
  }

  const conta = (s: Status) => linhas.filter((l) => l.status === s).length;
  const jaCompraram = linhas.filter((l) => l.tipo !== "manual").length;
  const novosSemana = linhas.filter((l) => diasDesde(dataEntradaDe(l)) <= 7).length;
  const novosMes = linhas.filter((l) => diasDesde(dataEntradaDe(l)) <= 30).length;
  const evolucao = useMemo(() => evolucaoClientes(linhas), [linhas]);

  function abrirFormulario(m: ClienteManual | null) {
    setEditandoId(m?.id ?? null);
    setNome(m?.nome ?? "");
    setCelular(m?.celular ?? "");
    setEmail(m?.email ?? "");
    setObservacoes(m?.observacoes ?? "");
    setErroForm(null);
    setCadastrando(true);
  }

  async function salvarCliente(e: FormEvent) {
    e.preventDefault();
    const problema = !nome.trim()
      ? "Informe o nome do cliente."
      : !celularValido(celular)
        ? "Celular inválido. Use DDD + número, ex.: (11) 99999-9999, ou deixe em branco."
        : null;
    setErroForm(problema);
    if (problema) return;
    setSalvando(true);
    try {
      const dados = { nome, celular, email, observacoes };
      if (editandoId) {
        const salvo = await atualizarClienteManualSupabase(editandoId, dados);
        setManuais((atual) => atual.map((x) => (x.id === salvo.id ? salvo : x)));
        mostrarToast("Cliente atualizado");
      } else {
        const novo = await inserirClienteManualSupabase(lojaId, dados);
        setManuais((atual) => [novo, ...atual]);
        mostrarToast("Cliente cadastrado!");
      }
      setCadastrando(false);
    } catch (err) {
      console.error(err);
      setErroForm("Não deu pra salvar o cliente. Tente de novo.");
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
          description={origens.length > 0 ? "Quem pede pelo site, pelas suas integrações e quem você cadastrou." : "Clientes cadastrados e quem já pediu na sua loja."}
          action={
            <Button className="h-11" onClick={() => abrirFormulario(null)}>
              <UserPlus /> Cadastrar cliente
            </Button>
          }
        />

        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
          <KpiCard label="Total de clientes" value={String(linhas.length)} caption="cadastrados e que já pediram" icon={<Users />} />
          <KpiCard label="Já compraram" value={String(jaCompraram)} caption="fizeram ao menos 1 pedido" icon={<ShoppingBag />} />
          <KpiCard label="Novos na semana" value={String(novosSemana)} caption="entraram nos últimos 7 dias" icon={<UserPlus />} />
          <KpiCard label="Novos no mês" value={String(novosMes)} caption="entraram nos últimos 30 dias" icon={<CalendarDays />} />
          <KpiCard label="Ativos" value={String(conta("Ativo"))} caption="pediram nos últimos 30 dias" icon={<HeartHandshake />} />
        </div>

        <Panel>
          <PanelHeader eyebrow="Base de clientes" title="Crescimento da base" description="Total de clientes acumulado nos últimos 6 meses" />
          <div className="h-64 p-5">
            <ResponsiveContainer>
              <AreaChart data={evolucao} margin={{ left: -20, right: 5 }}>
                <defs>
                  <linearGradient id="clientesFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="var(--admin-primary)" stopOpacity={0.16} />
                    <stop offset="100%" stopColor="var(--admin-primary)" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid vertical={false} stroke="var(--admin-border)" />
                <XAxis dataKey="label" tickLine={false} axisLine={false} fontSize={12} />
                <YAxis tickLine={false} axisLine={false} allowDecimals={false} width={30} />
                <Tooltip formatter={(v) => [String(v), "clientes"]} contentStyle={{ borderRadius: 6, border: "1px solid var(--admin-border)" }} />
                <Area dataKey="total" stroke="var(--admin-primary)" fill="url(#clientesFill)" strokeWidth={2.5} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </Panel>

        <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
          <Segmented
            items={["Todos", "Ativo", "Novo", "Inativo", "Cadastrado"].map((s) => `${s} (${s === "Todos" ? linhas.length : conta(s as Status)})`)}
            value={`${filter} (${filter === "Todos" ? linhas.length : conta(filter as Status)})`}
            onChange={(v) => setFilter(v.replace(/ \(\d+\)$/, ""))}
          />
          <div className="flex min-w-0 flex-col gap-3 sm:flex-row sm:items-center">
            {origens.length > 0 && (
              <select aria-label="Filtrar por origem" className={cn(fieldClass, "sm:w-44")} value={origemFiltro} onChange={(e) => setOrigemFiltro(e.target.value)}>
                <option value="todas">Todas as origens</option>
                <option value="proprio">{nomeOrigem("proprio")}</option>
                {origens.map((o) => (
                  <option key={o} value={o}>
                    {nomeOrigem(o)}
                  </option>
                ))}
              </select>
            )}
            <select aria-label="Ordenar clientes" className={cn(fieldClass, "sm:w-48")} value={ordem} onChange={(e) => setOrdem(e.target.value as typeof ordem)}>
              <option value="recente">Compra mais recente</option>
              <option value="gasto">Maior gasto</option>
              <option value="nome">Nome (A–Z)</option>
              <option value="entrada">Cliente mais novo</option>
            </select>
            <SearchBox placeholder="Buscar por nome ou celular" value={query} onChange={setQuery} className="min-w-0" />
            <Button variant="outline" className="h-10" disabled={visiveis.length === 0} onClick={exportarCsv}>
              <Download /> Exportar CSV
            </Button>
          </div>
        </div>

        <Panel>
          {visiveis.length === 0 ? (
            <EmptyState
              illustration="clipboard"
              title="Nenhum cliente encontrado"
              description={linhas.length === 0 ? "Cadastre um cliente ou espere o primeiro pedido pago." : "Ajuste a busca ou o filtro."}
            />
          ) : (
            <>
            <ul className="divide-y divide-admin-border md:hidden">
              {visiveis.map((l) => (
                <li key={l.chave}>
                  <button type="button" onClick={() => setSelecionado(l)} aria-label={`Ver perfil de ${l.nome}`} className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left">
                    <AvatarName initials={iniciaisDe(l.nome)} name={l.nome} detail={l.tipo === "externo" ? `via ${nomeOrigem(l.externo.origem)}` : `${formatMoney(totalGastoDe(l))} gastos`} />
                    <StatusBadge status={l.status} />
                  </button>
                </li>
              ))}
            </ul>
            <div className="hidden overflow-x-auto md:block">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="pl-5">Cliente</TableHead>
                    <TableHead>E-mail</TableHead>
                    <TableHead>Telefone</TableHead>
                    <TableHead>Total gasto</TableHead>
                    <TableHead>Última compra</TableHead>
                    <TableHead className="pr-5">Status</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {visiveis.map((l) => (
                    <TableRow
                      key={l.chave}
                      className="cursor-pointer"
                      tabIndex={0}
                      aria-label={`Ver perfil de ${l.nome}`}
                      onClick={() => setSelecionado(l)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          setSelecionado(l);
                        }
                      }}
                    >
                      <TableCell className="pl-5">
                        <AvatarName initials={iniciaisDe(l.nome)} name={l.nome} detail={l.tipo === "externo" ? `via ${nomeOrigem(l.externo.origem)}` : undefined} />
                      </TableCell>
                      <TableCell className="text-admin-muted-foreground">{emailDe(l) || "-"}</TableCell>
                      <TableCell className="text-admin-muted-foreground">{l.celular ? formatarTelefone(l.celular) : "-"}</TableCell>
                      <TableCell className="font-semibold">{formatMoney(totalGastoDe(l))}</TableCell>
                      <TableCell>{ultimaCompraDe(l) ? dataBR(ultimaCompraDe(l)!) : "-"}</TableCell>
                      <TableCell className="pr-5">
                        <StatusBadge status={l.status} />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
            </>
          )}
        </Panel>
      </div>

      <Dialog open={!!selecionado} onOpenChange={(v) => !v && setSelecionado(null)}>
        {selecionado && (
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle>Perfil do cliente</DialogTitle>
              <DialogDescription>
                {selecionado.tipo === "pedido"
                  ? "Resumo da relação desse cliente com a loja."
                  : selecionado.tipo === "externo"
                    ? `Cliente que pediu pelo ${nomeOrigem(selecionado.externo.origem)}.`
                    : "Cliente cadastrado por você, ainda sem pedidos."}
              </DialogDescription>
            </DialogHeader>
            <Panel className="p-5">
              <AvatarName
                initials={iniciaisDe(selecionado.nome)}
                name={selecionado.nome}
                detail={selecionado.tipo === "externo" ? `via ${nomeOrigem(selecionado.externo.origem)}` : selecionado.celular ? formatarTelefone(selecionado.celular) : undefined}
              />
              <div className="mt-5 space-y-3 text-sm">
                {selecionado.tipo === "pedido" ? (
                  <>
                    <Metric label="E-mail" value={selecionado.cliente.email ?? "-"} />
                    <Metric label="Total gasto" value={formatMoney(selecionado.cliente.total_gasto)} />
                    <Metric label="Pedidos" value={String(selecionado.cliente.pedidos)} />
                    <Metric label="Ticket médio" value={formatMoney(selecionado.cliente.total_gasto / selecionado.cliente.pedidos)} />
                    <Metric label="Primeiro pedido" value={dataBR(selecionado.cliente.primeiro_pedido_em)} />
                    <Metric label="Último pedido" value={dataBR(selecionado.cliente.ultimo_pedido_em)} />
                  </>
                ) : selecionado.tipo === "externo" ? (
                  <>
                    <Metric label="Origem" value={nomeOrigem(selecionado.externo.origem)} />
                    <Metric label="Total gasto" value={formatMoney(selecionado.externo.total_gasto)} />
                    <Metric label="Pedidos" value={String(selecionado.externo.pedidos)} />
                    <Metric label="Ticket médio" value={formatMoney(selecionado.externo.total_gasto / selecionado.externo.pedidos)} />
                    <Metric label="Primeiro pedido" value={dataBR(selecionado.externo.primeiro_pedido_em)} />
                    <Metric label="Último pedido" value={dataBR(selecionado.externo.ultimo_pedido_em)} />
                    <p className="pt-1 text-xs text-admin-muted-foreground">
                      O contato com este cliente é só pela plataforma: ela não repassa telefone nem e-mail de verdade.
                    </p>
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
            {selecionado.tipo !== "externo" && (linkWhatsapp(selecionado.celular) || selecionado.tipo === "manual") && (
              <DialogFooter className="gap-2">
                {linkWhatsapp(selecionado.celular) && (
                  <Button asChild variant="outline" className="h-11">
                    <a href={linkWhatsapp(selecionado.celular)!} target="_blank" rel="noopener noreferrer">
                      <MessageCircle /> Chamar no WhatsApp
                    </a>
                  </Button>
                )}
                {selecionado.tipo === "manual" && (
                  <Button
                    variant="outline"
                    className="h-11"
                    onClick={() => {
                      abrirFormulario(selecionado.manual);
                      setSelecionado(null);
                    }}
                  >
                    <Pencil /> Editar
                  </Button>
                )}
                {selecionado.tipo === "manual" && (
                  <Button
                    variant="outline"
                    className="h-11 text-admin-destructive"
                    onClick={() => {
                      setRemovendo(selecionado.manual);
                      setSelecionado(null);
                    }}
                  >
                    <Trash2 /> Remover cliente
                  </Button>
                )}
              </DialogFooter>
            )}
          </DialogContent>
        )}
      </Dialog>

      <Dialog open={cadastrando} onOpenChange={setCadastrando}>
        <DialogContent className="max-w-md">
          <DialogHeader className="text-left">
            <DialogTitle>{editandoId ? "Editar cliente" : "Cadastrar cliente"}</DialogTitle>
            <DialogDescription>Para clientes do balcão, telefone ou indicação. Só o nome é obrigatório.</DialogDescription>
          </DialogHeader>
          <form onSubmit={salvarCliente} noValidate className="grid gap-4">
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
            {erroForm && (
              <p role="alert" className="text-sm font-medium text-admin-destructive">
                {erroForm}
              </p>
            )}
            <DialogFooter className="gap-2">
              <Button type="button" variant="outline" className="h-11" onClick={() => setCadastrando(false)}>
                Cancelar
              </Button>
              <Button type="submit" className="h-11" disabled={salvando}>
                {salvando ? "Salvando..." : editandoId ? "Salvar" : "Cadastrar"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      <ConfirmarExclusao
        aberto={!!removendo}
        titulo="Remover cliente?"
        descricao={`${removendo?.nome ?? "O cliente"} sai da sua lista de cadastros. Não dá pra desfazer.`}
        onCancelar={() => setRemovendo(null)}
        onConfirmar={() => {
          if (removendo) remover(removendo);
          setRemovendo(null);
        }}
      />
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
