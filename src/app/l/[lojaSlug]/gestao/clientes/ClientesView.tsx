"use client";

import { quando } from "@/lib/quando";
import { SeletorCanal } from "@/components/admin/teifood/seletor-canal";
import { useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { baixarCSV, lerCsvComCabecalho } from "@/lib/csv";
import { Download, MoreHorizontal, Pencil, SlidersHorizontal, Trash2, Upload, UserPlus } from "lucide-react";
import { useParams, useSearchParams } from "next/navigation";
import { ChannelLogo, OrigemBadge } from "@/components/admin/teifood/origem-badge";
import { AppShell } from "@/components/admin/teifood/app-shell";
import { ConfirmarExclusao } from "@/components/admin/teifood/confirmar-exclusao";
import { AvatarName, COR_SITUACAO, EmptyState, Indicadores, PageHeader, Panel, SearchBox, StatusBadge, type Situacao } from "@/components/admin/teifood/shared";
import { Button } from "@/components/ui/shadcn/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/shadcn/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/shadcn/dropdown-menu";
import { Input } from "@/components/ui/shadcn/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/shadcn/table";
import { useToast } from "@/components/ui/toast/toast-context";
import { formatMoney } from "@/lib/format";
import { cn } from "@/lib/cn";
import type { ClienteAdmin } from "@/lib/data/clientes-admin";
import { statusCliente } from "@/lib/data/clientes-status";
import { clienteRepetido, motivoDuplicado } from "@/lib/duplicados";
import type { ClienteExterno } from "@/lib/data/clientes-externos";
import { nomeOrigem } from "@/lib/integracoes/origens";
import type { ClienteManual } from "@/lib/data/clientes-manuais";
import { atualizarClienteManualSupabase, inserirClienteManualSupabase, inserirClientesManuaisEmLoteSupabase, removerClienteManualSupabase } from "@/lib/data/clientes-manuais-client";
import type { PedidoImportado } from "@/lib/data/historico-importado";
import { formatDataHora } from "@/lib/format";

type DadosClienteForm = { nome: string; celular: string; email: string; endereco: string; observacoes: string; cpf: string; data_nascimento: string };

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

const dataBR = (iso: string) => new Date(iso).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });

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

// histórico importado (ver "Ranking") válido de um cliente manual: nunca cancelado, pra não
// inflar o total gasto/pedidos com venda que não aconteceu de verdade.
const historicoValidoDe = (l: Linha, historico: Map<string, PedidoImportado[]>) =>
  l.tipo === "manual" ? (historico.get(l.manual.id) ?? []).filter((p) => !p.cancelado) : [];

// Total gasto/pedidos/última compra entram na mesma coluna/ordenação pros 3 tipos de cliente —
// é o que faz a tabela (ordenar por "Maior gasto") servir de ranking: site, integrações e cadastro
// manual com histórico importado (Gestão > Clientes > Importação) juntos, sem tela separada.
const totalGastoDe = (l: Linha, historico: Map<string, PedidoImportado[]>) =>
  l.tipo === "pedido" ? l.cliente.total_gasto : l.tipo === "externo" ? l.externo.total_gasto : historicoValidoDe(l, historico).reduce((s, p) => s + p.valor_total, 0);
const ultimaCompraDe = (l: Linha, historico: Map<string, PedidoImportado[]>) =>
  l.tipo === "pedido"
    ? l.cliente.ultimo_pedido_em
    : l.tipo === "externo"
      ? l.externo.ultimo_pedido_em
      : historicoValidoDe(l, historico).reduce((maisRecente: string | null, p) => (!maisRecente || p.feito_em > maisRecente ? p.feito_em : maisRecente), null);

const pedidosDe = (l: Linha, historico: Map<string, PedidoImportado[]>) =>
  l.tipo === "pedido" ? l.cliente.pedidos : l.tipo === "externo" ? l.externo.pedidos : historicoValidoDe(l, historico).length;
const contatoDe = (l: Linha) => (l.celular ? formatarTelefone(l.celular) : null);

function Origem({ linha }: { linha: Linha }) {
  if (linha.tipo === "externo") return <OrigemBadge origem={linha.externo.origem} />;
  if (linha.tipo === "manual") return <span className="whitespace-nowrap">Cadastro manual</span>;
  return <OrigemBadge origem="proprio" />;
}

const diasDesde = (iso: string) => (Date.now() - new Date(iso).getTime()) / 86_400_000;

export function ClientesView({
  lojaId,
  nomeLoja,
  clientes,
  manuaisIniciais,
  externos,
  historicoImportado,
}: {
  lojaId: string;
  nomeLoja: string;
  clientes: Cliente[];
  manuaisIniciais: ClienteManual[];
  externos: ClienteExterno[];
  historicoImportado: PedidoImportado[];
}) {
  const { lojaSlug } = useParams<{ lojaSlug: string }>();
  const { mostrarToast } = useToast();
  // ?q= vem da busca Ctrl+K
  const q = useSearchParams().get("q") ?? "";
  const [query, setQuery] = useState(q);
  const [qVisto, setQVisto] = useState(q);
  if (qVisto !== q) {
    setQVisto(q);
    setQuery(q);
  }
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
  const [endereco, setEndereco] = useState("");
  const [observacoes, setObservacoes] = useState("");
  const [cpf, setCpf] = useState("");
  const [nascimento, setNascimento] = useState("");
  const [filtrosAbertos, setFiltrosAbertos] = useState(false);
  const [importando, setImportando] = useState(false);
  const [relatorioImportacao, setRelatorioImportacao] = useState<{ entraram: number; pulados: { nome: string; motivo: string }[] } | null>(null);
  // window.confirm() nativo fica mudo (sempre cancela, sem erro) em navegador automatizado de
  // teste — por isso usa diálogo próprio (ConfirmarExclusao) em vez de confirm() nesses dois casos.
  const [confirmarDuplicado, setConfirmarDuplicado] = useState<{ dados: DadosClienteForm; editandoId: string | null; nomeRepetido: string } | null>(null);
  const [confirmarImportacao, setConfirmarImportacao] = useState<{ novos: DadosClienteForm[]; pulados: { nome: string; motivo: string }[] } | null>(null);
  const inputCsvRef = useRef<HTMLInputElement>(null);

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

  // histórico importado (migration 2027-01-30), por cliente manual vinculado na importação.
  const historicoPorClienteManual = useMemo(() => {
    const m = new Map<string, PedidoImportado[]>();
    for (const p of historicoImportado) {
      if (!p.cliente_manual_id) continue;
      m.set(p.cliente_manual_id, [...(m.get(p.cliente_manual_id) ?? []), p]);
    }
    return m;
  }, [historicoImportado]);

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
      if (ordem === "gasto") return totalGastoDe(b, historicoPorClienteManual) - totalGastoDe(a, historicoPorClienteManual);
      if (ordem === "nome") return a.nome.localeCompare(b.nome, "pt-BR");
      if (ordem === "entrada") return tempo(dataEntradaDe(b)) - tempo(dataEntradaDe(a));
      return tempo(ultimaCompraDe(b, historicoPorClienteManual)) - tempo(ultimaCompraDe(a, historicoPorClienteManual));
    });
  }, [linhas, query, filter, origemFiltro, ordem, historicoPorClienteManual]);

  function exportarCsv() {
    baixarCSV(`clientes-${new Date().toISOString().slice(0, 10)}.csv`, [
      ["Nome", "E-mail", "Telefone", "Origem", "Total gasto", "Última compra", "Cliente desde", "Status"],
      ...visiveis.map((l) => [
        l.nome,
        emailDe(l) ?? "",
        l.celular ? formatarTelefone(l.celular) : "",
        nomeOrigem(origemDe(l)),
        totalGastoDe(l, historicoPorClienteManual).toFixed(2).replace(".", ","),
        ultimaCompraDe(l, historicoPorClienteManual) ? dataBR(ultimaCompraDe(l, historicoPorClienteManual)!) : "",
        dataBR(dataEntradaDe(l)),
        l.status,
      ]),
    ]);
  }

  const conta = (s: Status) => linhas.filter((l) => l.status === s).length;
  const jaCompraram = linhas.filter((l) => l.tipo !== "manual").length;
  const novosSemana = linhas.filter((l) => diasDesde(dataEntradaDe(l)) <= 7).length;
  const novosMes = linhas.filter((l) => diasDesde(dataEntradaDe(l)) <= 30).length;

  function abrirFormulario(m: ClienteManual | null) {
    setEditandoId(m?.id ?? null);
    setNome(m?.nome ?? "");
    setCelular(m?.celular ?? "");
    setEmail(m?.email ?? "");
    setEndereco(m?.endereco ?? "");
    setObservacoes(m?.observacoes ?? "");
    setCpf(m?.cpf ?? "");
    setNascimento(m?.data_nascimento ?? "");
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
    const dados: DadosClienteForm = { nome, celular, email, endereco, observacoes, cpf, data_nascimento: nascimento };
    const repetido = clienteRepetido(editandoId ? manuais.filter((x) => x.id !== editandoId) : [...clientes, ...manuais], nome, celular);
    if (repetido) {
      setConfirmarDuplicado({ dados, editandoId, nomeRepetido: repetido.nome });
      return;
    }
    await salvarClienteDeFato(dados, editandoId);
  }

  async function salvarClienteDeFato(dados: DadosClienteForm, idAlvo: string | null) {
    setSalvando(true);
    try {
      if (idAlvo) {
        const salvo = await atualizarClienteManualSupabase(idAlvo, dados);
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

  // Importação em lote (item 4 do relatório de limitações da migração BigDim->TeiFood,
  // 29/12/2026): CSV com cabeçalho nome/celular/email/endereco/observacoes. Duplicado (mesmo
  // nome ou celular de quem já existe, ou repetido dentro do próprio arquivo) é ignorado.
  async function importarCsv(arquivo: File) {
    const brutas = lerCsvComCabecalho(await arquivo.text(), {
      nome: ["nome", "cliente"],
      celular: ["celular", "telefone", "whatsapp"],
      email: ["email", "e-mail"],
      endereco: ["endereco", "endereço"],
      bairro: ["bairro"],
      cidade: ["cidade"],
      cep: ["cep"],
      observacoes: ["observacoes", "observações", "obs"],
      cpf: ["cpf"],
      data_nascimento: ["nascimento", "data_nascimento", "data de nascimento"],
    }).filter((l) => l.nome.trim());
    if (brutas.length === 0) return mostrarToast("Nenhuma linha com nome encontrada no arquivo.", "erro");

    // bairro/cidade/cep vêm de planilhas que separam o endereço em colunas (ex.: BigDim): junta
    // tudo no mesmo campo de texto livre, já que clientes_manuais não guarda endereço estruturado.
    const linhas = brutas.map(({ bairro, cidade, cep, ...l }) => ({
      ...l,
      endereco: [l.endereco, bairro, cidade, cep].filter((p) => p?.trim()).join(", "),
    }));

    const existentes = [...clientes, ...manuais];
    const novos: typeof linhas = [];
    const pulados: { nome: string; motivo: string }[] = [];
    for (const l of linhas) {
      const motivo = motivoDuplicado([...existentes, ...novos], l.nome, l.celular, l.email);
      if (motivo) pulados.push({ nome: l.nome, motivo });
      else novos.push(l);
    }
    if (novos.length === 0) return mostrarToast(`Todas as ${linhas.length} linhas já existem como cliente (${pulados.length} duplicada(s)).`, "erro");
    setConfirmarImportacao({ novos, pulados });
  }

  async function confirmarImportacaoCsvDeFato() {
    if (!confirmarImportacao) return;
    const { novos, pulados } = confirmarImportacao;
    setConfirmarImportacao(null);
    setImportando(true);
    try {
      const inseridos = await inserirClientesManuaisEmLoteSupabase(lojaId, novos);
      setManuais((atual) => [...inseridos, ...atual]);
      setRelatorioImportacao({ entraram: inseridos.length, pulados });
    } catch (err) {
      console.error(err);
      mostrarToast("Não deu pra importar o arquivo. Tente de novo.", "erro");
    } finally {
      setImportando(false);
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
      mostrarToast((err as { code?: string }).code === "23503" ? "Este cliente tem fiado no Caixa e não pode ser removido." : "Não deu pra remover o cliente. Tente de novo.", "erro");
    }
  }

  return (
    <AppShell lojaSlug={lojaSlug} nomeLoja={nomeLoja}>
      <div className="space-y-4">
        <PageHeader
          title="Clientes"
         
          action={
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" className="h-11" disabled={importando} onClick={() => inputCsvRef.current?.click()}>
                <Upload /> {importando ? "Importando..." : "Importar CSV"}
              </Button>
              <input
                ref={inputCsvRef}
                type="file"
                accept=".csv,text/csv"
                className="hidden"
                onChange={(e) => {
                  const arquivo = e.target.files?.[0];
                  e.target.value = "";
                  if (arquivo) void importarCsv(arquivo);
                }}
              />
              <Button className="h-11" onClick={() => abrirFormulario(null)}>
                <UserPlus /> Cadastrar cliente
              </Button>
            </div>
          }
        />

        <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4 lg:gap-4">
          <Numero rotulo="Clientes" valor={linhas.length} detalhe={`${jaCompraram} já compraram`} />
          <Numero rotulo="Ativos" valor={conta("Ativo")} detalhe="Últimos 30 dias" situacao="pronto" />
          <Numero rotulo="Novos no mês" valor={novosMes} detalhe={`${novosSemana} na semana`} />
          <Numero rotulo="Inativos" valor={conta("Inativo")} detalhe="Sem pedido há mais de 30 dias" situacao="preparo" />
        </div>

        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <SearchBox placeholder="Buscar por nome ou celular" value={query} onChange={setQuery} className="basis-full sm:w-auto sm:min-w-64 sm:flex-1 sm:basis-0" />
            <Button variant="outline" className="h-11 sm:hidden" aria-expanded={filtrosAbertos} onClick={() => setFiltrosAbertos((v) => !v)}>
              <SlidersHorizontal /> Filtrar
            </Button>
            <div className={cn("order-last w-full gap-2 sm:order-none sm:flex sm:w-auto", filtrosAbertos ? "grid" : "hidden")}>
              {origens.length > 0 && (
                <SeletorCanal
                  rotulo="Filtrar por origem"
                  className="sm:w-52"
                  value={origemFiltro}
                  onChange={setOrigemFiltro}
                  opcoes={[{ valor: "todas", rotulo: "Todas as origens" }, { valor: "proprio", rotulo: nomeOrigem("proprio"), origem: "proprio" }, ...origens.map((o) => ({ valor: o, rotulo: nomeOrigem(o), origem: o }))]}
                />
              )}
              <select aria-label="Situação do cliente" className={cn(fieldClass, "h-11 sm:w-44")} value={filter} onChange={(e) => setFilter(e.target.value)}>
                {(["Todos", "Ativo", "Novo", "Inativo", "Cadastrado"] as const).map((s) => (
                  <option key={s} value={s}>
                    {s} ({s === "Todos" ? linhas.length : conta(s)})
                  </option>
                ))}
              </select>
              <select aria-label="Ordenar clientes" className={cn(fieldClass, "h-11 sm:w-52")} value={ordem} onChange={(e) => setOrdem(e.target.value as typeof ordem)}>
                <option value="recente">Compra mais recente</option>
                <option value="gasto">Ranking: maior gasto</option>
                <option value="nome">Nome (A–Z)</option>
                <option value="entrada">Cliente mais novo</option>
              </select>
            </div>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="icon" className="size-11 shrink-0" aria-label="Mais ações">
                  <MoreHorizontal />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem disabled={visiveis.length === 0} className="data-[disabled]:opacity-50" onSelect={exportarCsv}>
                  <Download /> Exportar CSV
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>

        {visiveis.length === 0 ? (
          <Panel>
            <EmptyState
              illustration="clipboard"
              title="Nenhum cliente encontrado"
              description={linhas.length === 0 ? "Cadastre um cliente ou espere o primeiro pedido pago." : "Ajuste a busca ou o filtro."}
            />
          </Panel>
        ) : (
          <>
            <ul className="grid gap-2.5 md:grid-cols-2 xl:hidden">
              {visiveis.map((l) => (
                <li key={l.chave} className="min-w-0">
                  <button
                    type="button"
                    onClick={() => setSelecionado(l)}
                    aria-label={`Ver perfil de ${l.nome}`}
                    className="block h-full w-full rounded-mv border border-admin-border bg-admin-card px-3 py-2 text-left shadow-(--mv-sombra) hover:bg-admin-muted/50"
                  >
                    <span className="flex items-center justify-between gap-3 border-b border-admin-border pb-2">
                      <AvatarName initials={iniciaisDe(l.nome)} name={l.nome} detail={emailDe(l) ?? undefined} />
                      <span className="shrink-0">
                        <StatusBadge status={l.status} />
                      </span>
                    </span>
                    <Campo rotulo="Contato">{contatoDe(l) ?? "-"}</Campo>
                    <Campo rotulo="Origem">
                      <Origem linha={l} />
                    </Campo>
                    <Campo rotulo="Pedidos">{pedidosDe(l, historicoPorClienteManual)}</Campo>
                    <Campo rotulo="Total gasto">{formatMoney(totalGastoDe(l, historicoPorClienteManual))}</Campo>
                    <Campo rotulo="Último pedido">{ultimaCompraDe(l, historicoPorClienteManual) ? quando(ultimaCompraDe(l, historicoPorClienteManual)!) : "-"}</Campo>
                  </button>
                </li>
              ))}
            </ul>
            <Panel className="hidden overflow-hidden xl:block">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="pl-5">Cliente</TableHead>
                    <TableHead>Contato</TableHead>
                    <TableHead>Origem</TableHead>
                    <TableHead>Pedidos</TableHead>
                    <TableHead>Total gasto</TableHead>
                    <TableHead>Último pedido</TableHead>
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
                        <AvatarName initials={iniciaisDe(l.nome)} name={l.nome} detail={emailDe(l) ?? undefined} />
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-admin-muted-foreground">{contatoDe(l) ?? "-"}</TableCell>
                      <TableCell>
                        <Origem linha={l} />
                      </TableCell>
                      <TableCell>{pedidosDe(l, historicoPorClienteManual)}</TableCell>
                      <TableCell className="whitespace-nowrap font-semibold">{formatMoney(totalGastoDe(l, historicoPorClienteManual))}</TableCell>
                      <TableCell>{ultimaCompraDe(l, historicoPorClienteManual) ? quando(ultimaCompraDe(l, historicoPorClienteManual)!) : "-"}</TableCell>
                      <TableCell className="pr-5">
                        <StatusBadge status={l.status} />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </Panel>
          </>
        )}
      </div>

      <Dialog open={!!selecionado} onOpenChange={(v) => !v && setSelecionado(null)}>
        {selecionado && (
          <DialogContent className="left-auto right-0 top-0 flex h-dvh max-h-none w-full max-w-md translate-x-0 translate-y-0 flex-col gap-0 overflow-hidden rounded-none p-0 sm:rounded-l-xl">
            <DialogHeader className="border-b border-admin-border p-4 text-left">
              <DialogTitle className="break-words">{selecionado.nome}</DialogTitle>
              <DialogDescription>
                {selecionado.tipo === "pedido"
                  ? "Cliente que pediu pelo TeiFood."
                  : selecionado.tipo === "externo"
                    ? `Cliente que pediu pelo ${nomeOrigem(selecionado.externo.origem)}.`
                    : "Cadastrado por você, ainda sem pedidos."}
              </DialogDescription>
              <div className="mt-1 flex flex-wrap items-center gap-2">
                <StatusBadge status={selecionado.status} />
                {selecionado.celular && <span className="text-sm font-semibold tabular-nums">{formatarTelefone(selecionado.celular)}</span>}
                {emailDe(selecionado) && <span className="min-w-0 break-all text-sm text-admin-muted-foreground">{emailDe(selecionado)}</span>}
              </div>
              {selecionado.tipo !== "externo" && linkWhatsapp(selecionado.celular) && (
                <Button asChild variant="outline" className="mt-2 h-11 w-full">
                  <a href={linkWhatsapp(selecionado.celular)!} target="_blank" rel="noopener noreferrer">
                    <ChannelLogo origem="whatsapp" altura={18} /> Chamar no WhatsApp
                  </a>
                </Button>
              )}
            </DialogHeader>
            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4 text-sm">
              {selecionado.tipo === "manual" ? (
                <>
                  <Metric label="Cadastrado em" value={dataBR(selecionado.manual.criado_em)} />
                  {selecionado.manual.endereco && (
                    <div>
                      <p className="text-admin-muted-foreground">Endereço</p>
                      <p className="mt-1 whitespace-pre-wrap break-words font-semibold">{selecionado.manual.endereco}</p>
                    </div>
                  )}
                  {(selecionado.manual.cpf || selecionado.manual.data_nascimento) && (
                    <div className="flex gap-6">
                      {selecionado.manual.cpf && (
                        <div>
                          <p className="text-admin-muted-foreground">CPF</p>
                          <p className="mt-1 font-semibold">{selecionado.manual.cpf}</p>
                        </div>
                      )}
                      {selecionado.manual.data_nascimento && (
                        <div>
                          <p className="text-admin-muted-foreground">Nascimento</p>
                          <p className="mt-1 font-semibold">{dataBR(selecionado.manual.data_nascimento)}</p>
                        </div>
                      )}
                    </div>
                  )}
                  <div>
                    <p className="text-admin-muted-foreground">Observações</p>
                    <p className="mt-1 whitespace-pre-wrap break-words font-semibold">{selecionado.manual.observacoes ?? "-"}</p>
                  </div>
                  <HistoricoImportadoDoCliente pedidos={historicoPorClienteManual.get(selecionado.manual.id) ?? []} />
                </>
              ) : (
                (() => {
                  const r = selecionado.tipo === "pedido" ? selecionado.cliente : selecionado.externo;
                  return (
                    <>
                      <Indicadores
                        itens={[
                          { rotulo: "Total gasto", valor: formatMoney(r.total_gasto) },
                          { rotulo: "Pedidos", valor: r.pedidos },
                        ]}
                      />
                      <Metric label="Ticket médio" value={formatMoney(r.total_gasto / r.pedidos)} />
                      <Metric label="Primeiro pedido" value={dataBR(r.primeiro_pedido_em)} />
                      <Metric label="Último pedido" value={quando(r.ultimo_pedido_em)} />
                      {selecionado.tipo === "externo" && (
                        <p className="text-xs text-admin-muted-foreground">
                          O contato com este cliente é só pela plataforma: ela não repassa telefone nem e-mail de verdade.
                        </p>
                      )}
                    </>
                  );
                })()
              )}
            </div>
            {selecionado.tipo === "manual" && (
              <DialogFooter className="justify-between gap-6 border-t border-admin-border p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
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
                <Button
                  variant="ghost"
                  className="h-11 text-sit-erro"
                  onClick={() => {
                    setRemovendo(selecionado.manual);
                    setSelecionado(null);
                  }}
                >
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
            <DialogTitle>{editandoId ? "Editar cliente" : "Cadastrar cliente"}</DialogTitle>
          </DialogHeader>
          <form onSubmit={salvarCliente} className="grid gap-4">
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
              <label htmlFor="cli-endereco" className="mb-1.5 block text-xs font-bold text-admin-muted-foreground">
                Endereço
              </label>
              <Input id="cli-endereco" value={endereco} onChange={(e) => setEndereco(e.target.value)} placeholder="Rua, número, bairro — opcional" />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="cli-cpf" className="mb-1.5 block text-xs font-bold text-admin-muted-foreground">
                  CPF
                </label>
                <Input id="cli-cpf" value={cpf} onChange={(e) => setCpf(e.target.value)} placeholder="opcional" />
              </div>
              <div>
                <label htmlFor="cli-nascimento" className="mb-1.5 block text-xs font-bold text-admin-muted-foreground">
                  Data de nascimento
                </label>
                <Input id="cli-nascimento" type="date" value={nascimento} onChange={(e) => setNascimento(e.target.value)} />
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
      <Dialog open={!!relatorioImportacao} onOpenChange={(v) => !v && setRelatorioImportacao(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader className="text-left">
            <DialogTitle>Importação concluída</DialogTitle>
            <DialogDescription>
              {relatorioImportacao?.entraram} cliente(s) importado(s)
              {relatorioImportacao?.pulados.length ? `, ${relatorioImportacao.pulados.length} ignorado(s) por duplicidade` : ""}.
            </DialogDescription>
          </DialogHeader>
          {!!relatorioImportacao?.pulados.length && (
            <ul className="max-h-60 space-y-1 overflow-y-auto text-sm">
              {relatorioImportacao.pulados.map((p, i) => (
                <li key={i} className="flex justify-between gap-2">
                  <span className="truncate font-medium">{p.nome}</span>
                  <span className="shrink-0 text-admin-muted-foreground">{p.motivo}</span>
                </li>
              ))}
            </ul>
          )}
          <DialogFooter>
            <Button className="h-11" onClick={() => setRelatorioImportacao(null)}>
              Entendi
            </Button>
          </DialogFooter>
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
      <ConfirmarExclusao
        aberto={!!confirmarDuplicado}
        titulo="Cliente parecido já existe"
        descricao={`Já existe o cliente "${confirmarDuplicado?.nomeRepetido}" com esse nome ou celular. Salvar mesmo assim?`}
        rotulo="Salvar mesmo assim"
        icone={UserPlus}
        onCancelar={() => setConfirmarDuplicado(null)}
        onConfirmar={() => {
          if (confirmarDuplicado) void salvarClienteDeFato(confirmarDuplicado.dados, confirmarDuplicado.editandoId);
          setConfirmarDuplicado(null);
        }}
      />
      <ConfirmarExclusao
        aberto={!!confirmarImportacao}
        titulo="Importar clientes?"
        descricao={`Importar ${confirmarImportacao?.novos.length ?? 0} cliente(s) novo(s)${confirmarImportacao?.pulados.length ? ` (${confirmarImportacao.pulados.length} duplicado(s), serão ignorados)` : ""}?`}
        rotulo="Importar"
        icone={Upload}
        onCancelar={() => setConfirmarImportacao(null)}
        onConfirmar={confirmarImportacaoCsvDeFato}
      />
    </AppShell>
  );
}

function Numero({ rotulo, valor, detalhe, situacao }: { rotulo: string; valor: number; detalhe: string; situacao?: Situacao }) {
  return (
    <Panel className="min-w-0 p-3 md:p-4">
      <p className="text-[13px] font-semibold text-admin-muted-foreground">{rotulo}</p>
      <p className={cn("my-1 text-2xl font-extrabold tabular-nums md:text-[1.7rem]", situacao && COR_SITUACAO[situacao])}>{valor}</p>
      <p className="text-xs text-admin-muted-foreground">{detalhe}</p>
    </Panel>
  );
}

function Campo({ rotulo, children }: { rotulo: string; children: ReactNode }) {
  return (
    <span className="flex items-center justify-between gap-3 py-1">
      <span className="text-xs text-admin-muted-foreground">{rotulo}</span>
      <span className="min-w-0 text-right text-sm font-semibold tabular-nums">{children}</span>
    </span>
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

// Histórico vindo da importação (Gestão > Clientes > Importação). Nunca é pedido de verdade da
// loja: não entra em Receita/Relatórios/Caixa, é só o que o lojista trouxe do sistema anterior.
function HistoricoImportadoDoCliente({ pedidos }: { pedidos: PedidoImportado[] }) {
  if (pedidos.length === 0) return null;
  const total = pedidos.reduce((s, p) => s + p.valor_total, 0);
  const ordenados = [...pedidos].sort((a, b) => new Date(b.feito_em).getTime() - new Date(a.feito_em).getTime());
  return (
    <div>
      <p className="text-admin-muted-foreground">Histórico importado ({pedidos.length}, total {formatMoney(total)})</p>
      <ul className="mt-1 space-y-2">
        {ordenados.slice(0, 10).map((p) => (
          <li key={p.id} className="flex justify-between gap-3 border-b border-admin-border pb-1.5 last:border-0">
            <span className="min-w-0">
              <span className="block text-xs text-admin-muted-foreground">
                {formatDataHora(p.feito_em)}
                {p.cancelado ? " · Cancelado" : ""}
              </span>
              <span className="block truncate text-xs">{p.itens.map((i) => `${i.quantidade}× ${i.produto_nome}`).join(", ") || "Pedido"}</span>
            </span>
            <span className={cn("shrink-0 font-semibold tabular-nums", p.cancelado && "text-admin-muted-foreground line-through")}>{formatMoney(p.valor_total)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
