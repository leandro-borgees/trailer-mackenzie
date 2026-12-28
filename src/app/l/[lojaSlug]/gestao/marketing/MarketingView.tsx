"use client";

import { quando } from "@/lib/quando";
import { useMemo, useState, type ComponentType } from "react";
import { useParams } from "next/navigation";
import { BellRing, ChevronRight, Download, MoreHorizontal, Pencil, Plus, Send, Trash2 } from "lucide-react";
import { AppShell } from "@/components/admin/mesaviva/app-shell";
import { ConfirmarExclusao } from "@/components/admin/mesaviva/confirmar-exclusao";
import { EmptyState, FUNDO_SITUACAO, PageHeader, Panel, SearchBox, type Situacao } from "@/components/admin/mesaviva/shared";
import { Button } from "@/components/ui/shadcn/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/shadcn/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/shadcn/dropdown-menu";
import { Input } from "@/components/ui/shadcn/input";
import { Label } from "@/components/ui/shadcn/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/shadcn/table";
import { Textarea } from "@/components/ui/shadcn/textarea";
import { useToast } from "@/components/ui/toast/toast-context";
import { cn } from "@/lib/cn";
import { atualizarCampanhaSupabase, criarCampanhaSupabase, removerCampanhaSupabase } from "@/lib/data/campanhas-admin-client";
import type { CanalCampanha, Campanha, EnvioCampanha, PublicoCampanha, StatusCampanha, TipoCampanha } from "@/lib/data/campanhas-admin";
import { baixarCSV } from "@/lib/csv";
import { aplicarVariaveis, pertenceAoPublico, type ClienteCampanha } from "@/lib/marketing/campanha";
import { EnviarCampanha } from "./EnviarCampanha";
import { ChannelLogo } from "@/components/admin/mesaviva/origem-badge";

// o canal aparece com a logo da marca
const IconeWhatsapp = () => <ChannelLogo origem="whatsapp" altura={20} />;

const canais: { id: CanalCampanha; Icon: ComponentType<{ className?: string }>; label: string }[] = [
  { id: "whatsapp", Icon: IconeWhatsapp, label: "WhatsApp" },
  { id: "push", Icon: BellRing, label: "Push" },
  { id: "notificacao", Icon: Send, label: "Notificação" },
];

const publicoLabel: Record<PublicoCampanha, string> = {
  todos: "Todos os clientes",
  inativos_30_dias: "Inativos há 30 dias",
  recorrentes: "Clientes recorrentes",
  aniversariantes: "Aniversariantes do mês",
};

const statusLabel: Record<StatusCampanha, string> = {
  rascunho: "Rascunho",
  agendada: "Agendada",
  ativa: "Ativa",
  concluida: "Concluída",
  cancelada: "Cancelada",
};

const tipoLabel: Record<TipoCampanha, string> = {
  promocao: "Promoção",
  recuperacao: "Recuperação",
  novidade: "Novidade",
  relacionamento: "Relacionamento",
};

const tomStatus: Record<StatusCampanha, Situacao> = {
  rascunho: "preparo",
  agendada: "entrega",
  ativa: "pronto",
  concluida: "concluido",
  cancelada: "erro",
};

function Selo({ status }: { status: StatusCampanha }) {
  return <span className={cn("inline-flex whitespace-nowrap rounded-[5px] px-2.5 py-1 text-xs font-bold", FUNDO_SITUACAO[tomStatus[status]])}>{statusLabel[status]}</span>;
}

// Próximos status possíveis a partir de cada um (ações do detalhe).
const acoesStatus: Record<StatusCampanha, { para: StatusCampanha; label: string }[]> = {
  rascunho: [{ para: "ativa", label: "Ativar" }],
  agendada: [{ para: "ativa", label: "Ativar agora" }, { para: "cancelada", label: "Cancelar" }],
  ativa: [{ para: "concluida", label: "Concluir" }, { para: "cancelada", label: "Cancelar" }],
  concluida: [],
  cancelada: [{ para: "rascunho", label: "Voltar para rascunho" }],
};

const modelos: { titulo: string; tipo: TipoCampanha; publico: PublicoCampanha; texto: string }[] = [
  {
    titulo: "Promoção de fim de semana",
    tipo: "promocao",
    publico: "todos",
    texto: "Oi! Neste fim de semana tem promoção especial no nosso cardápio. Peça pelo link e retire no balcão sem fila!",
  },
  {
    titulo: "Sentimos sua falta",
    tipo: "recuperacao",
    publico: "inativos_30_dias",
    texto: "Faz um tempinho que você não pede com a gente. Que tal matar a saudade hoje? Seu pedido já sai quentinho.",
  },
  {
    titulo: "Novidade no cardápio",
    tipo: "novidade",
    publico: "todos",
    texto: "Chegou novidade no cardápio! Vem experimentar e conta pra gente o que achou.",
  },
  {
    titulo: "Obrigado por voltar",
    tipo: "relacionamento",
    publico: "recorrentes",
    texto: "Você é cliente especial pra gente! Obrigado por pedir sempre. Continue de olho, tem novidade chegando.",
  },
];

const fieldClass =
  "w-full rounded-md border border-admin-input bg-admin-card px-3 py-2 text-sm text-admin-foreground placeholder:text-admin-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-admin-ring";

export function MarketingView({
  lojaId,
  nomeLoja,
  campanhasIniciais,
  clientes,
  enviosIniciais,
  comPush,
}: {
  lojaId: string;
  nomeLoja: string;
  campanhasIniciais: Campanha[];
  clientes: ClienteCampanha[];
  enviosIniciais: EnvioCampanha[];
  comPush: string[];
}) {
  const { lojaSlug } = useParams<{ lojaSlug: string }>();
  const { mostrarToast } = useToast();
  const [passo, setPasso] = useState<1 | 2>(1);
  const [modal, setModal] = useState(false);
  const [editandoId, setEditandoId] = useState<string | null>(null);
  const [detalhe, setDetalhe] = useState<Campanha | null>(null);
  const [excluindo, setExcluindo] = useState<Campanha | null>(null);
  const [campanhas, setCampanhas] = useState(campanhasIniciais);
  const [salvando, setSalvando] = useState(false);

  const [nome, setNome] = useState("");
  const [tipo, setTipo] = useState<TipoCampanha>("promocao");
  const [publico, setPublico] = useState<PublicoCampanha>("todos");
  const [canal, setCanal] = useState<CanalCampanha | null>(null);
  const [mensagem, setMensagem] = useState("");

  const [envios, setEnvios] = useState(enviosIniciais);
  const [busca, setBusca] = useState("");
  const [filtroStatus, setFiltroStatus] = useState<"todas" | StatusCampanha>("todas");
  const comPushSet = useMemo(() => new Set(comPush), [comPush]);

  // mesmas regras do envio: o número da tela é o número de quem recebe.
  const tamanhoPublico = useMemo(() => {
    const t = {} as Record<PublicoCampanha, number>;
    for (const p of Object.keys(publicoLabel) as PublicoCampanha[]) t[p] = clientes.filter((c) => pertenceAoPublico(c, p)).length;
    return t;
  }, [clientes]);
  const totalContatos = tamanhoPublico.todos;

  const visiveis = campanhas.filter(
    (c) => (filtroStatus === "todas" || c.status === filtroStatus) && c.nome.toLowerCase().includes(busca.trim().toLowerCase()),
  );
  const enviadosDe = (id: string) => new Set(envios.filter((e) => e.campanha_id === id).map((e) => e.cliente_id)).size;

  function registrarEnvios(campanha: Campanha, novos: EnvioCampanha[]) {
    setEnvios((atual) => {
      const chaves = new Set(atual.map((e) => `${e.campanha_id}|${e.cliente_id}|${e.canal}`));
      return [...atual, ...novos.filter((e) => !chaves.has(`${e.campanha_id}|${e.cliente_id}|${e.canal}`))];
    });
    // primeiro envio coloca a campanha em andamento
    if (campanha.status === "rascunho" || campanha.status === "agendada") void mudarStatus(campanha, "ativa", true);
  }

  function exportarCSV() {
    baixarCSV("campanhas.csv", [
      ["Campanha", "Tipo", "Público", "Canal", "Status", "Clientes alcançados", "Criada em"],
      ...visiveis.map((c) => [
        c.nome,
        tipoLabel[c.tipo],
        publicoLabel[c.publico_alvo],
        c.canal ? canais.find((x) => x.id === c.canal)!.label : "",
        statusLabel[c.status],
        String(enviadosDe(c.id)),
        new Date(c.criado_em).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" }),
      ]),
    ]);
  }

  function abrirNova() {
    setEditandoId(null);
    setNome("");
    setTipo("promocao");
    setPublico("todos");
    setCanal(null);
    setMensagem("");
    setPasso(1);
    setModal(true);
  }

  function usarModelo(m: (typeof modelos)[number]) {
    setNome(m.titulo);
    setTipo(m.tipo);
    setPublico(m.publico);
    setMensagem(m.texto);
    setPasso(2);
  }

  // atalho dos cartões: abre a nova campanha já no passo da mensagem
  function novaComModelo(m: (typeof modelos)[number]) {
    abrirNova();
    usarModelo(m);
  }

  function abrirEdicao(c: Campanha) {
    setEditandoId(c.id);
    setNome(c.nome);
    setTipo(c.tipo);
    setPublico(c.publico_alvo);
    setCanal(c.canal);
    setMensagem(c.mensagem ?? "");
    setDetalhe(null);
    setPasso(2);
    setModal(true);
  }

  async function salvar() {
    if (!nome.trim()) return;
    setSalvando(true);
    try {
      if (editandoId) {
        const atualizada = await atualizarCampanhaSupabase(editandoId, {
          nome: nome.trim(),
          tipo,
          publico_alvo: publico,
          canal,
          mensagem: mensagem.trim() || null,
        });
        setCampanhas((atual) => atual.map((c) => (c.id === editandoId ? atualizada : c)));
        setDetalhe(atualizada);
        mostrarToast("Campanha atualizada");
      } else {
        const nova = await criarCampanhaSupabase(lojaId, { nome: nome.trim(), tipo, publicoAlvo: publico, canal, mensagem: mensagem.trim() });
        setCampanhas((atual) => [nova, ...atual]);
        // abre o envio; nada é disparado sozinho
        setDetalhe(nova);
        mostrarToast("Campanha criada");
      }
      setModal(false);
    } catch (e) {
      console.error(e);
      mostrarToast("Não deu pra salvar a campanha. Tente de novo.", "erro");
    } finally {
      setSalvando(false);
    }
  }

  async function mudarStatus(c: Campanha, para: StatusCampanha, silencioso = false) {
    try {
      const atualizada = await atualizarCampanhaSupabase(c.id, { status: para });
      setCampanhas((atual) => atual.map((x) => (x.id === c.id ? atualizada : x)));
      setDetalhe((d) => (d?.id === c.id ? atualizada : d));
      if (!silencioso) mostrarToast(`Campanha: ${statusLabel[para].toLowerCase()}`);
    } catch (e) {
      console.error(e);
      mostrarToast("Não deu pra mudar o status. Tente de novo.", "erro");
    }
  }

  async function excluir(c: Campanha) {
    try {
      await removerCampanhaSupabase(c.id);
      setCampanhas((atual) => atual.filter((x) => x.id !== c.id));
      setDetalhe(null);
      mostrarToast("Campanha excluída");
    } catch (e) {
      console.error(e);
      mostrarToast("Não deu pra excluir a campanha. Tente de novo.", "erro");
    }
  }

  // "agendada" e "aniversariantes" não têm disparo: só aparecem em campanha que já os usa.
  const statusFiltraveis = (Object.keys(statusLabel) as StatusCampanha[]).filter((s) => s !== "agendada" || campanhas.some((c) => c.status === s));
  const publicoOriginal = campanhas.find((c) => c.id === editandoId)?.publico_alvo;
  const publicos = (Object.keys(publicoLabel) as PublicoCampanha[]).filter((p) => p !== "aniversariantes" || publicoOriginal === p);
  const clientesDe = (n: number) => `${n} cliente${n === 1 ? "" : "s"}`;
  const dataDe = (c: Campanha) => quando(c.criado_em);

  return (
    <AppShell lojaSlug={lojaSlug} nomeLoja={nomeLoja}>
      <div className="space-y-4">
        <PageHeader
          title="Campanhas"
          description={`${totalContatos} contato${totalContatos === 1 ? "" : "s"} que já pediram · ${comPush.length} com avisos ativados`}
          action={
            <Button className="h-11" onClick={abrirNova}>
              <Plus /> Nova campanha
            </Button>
          }
        />

        <section aria-label="Modelos de mensagem" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {modelos.map((m) => (
            <Panel key={m.titulo} className="flex min-w-0 flex-col items-start p-4 md:p-5">
              <h2 className="text-lg font-extrabold leading-snug tracking-tight">{m.titulo}</h2>
              <p className="mt-1 text-xs text-admin-muted-foreground">
                {tipoLabel[m.tipo]} · {publicoLabel[m.publico]}
              </p>
              <p className="mb-4 mt-2 text-sm text-admin-muted-foreground">{m.texto}</p>
              <Button variant="outline" className="mt-auto h-11" aria-label={`Usar modelo ${m.titulo}`} onClick={() => novaComModelo(m)}>
                Usar modelo
              </Button>
            </Panel>
          ))}
        </section>

        <Panel className="min-w-0 max-lg:border-0 max-lg:bg-transparent max-lg:shadow-none">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 lg:px-5 lg:py-4">
            <h2 className="text-lg font-extrabold tracking-tight">Campanhas recentes</h2>
            {campanhas.length > 0 && (
              <div className="flex w-full flex-wrap items-center gap-2 lg:w-auto">
                <SearchBox placeholder="Buscar campanha..." value={busca} onChange={setBusca} className="sm:w-full lg:w-64" />
                <select className={cn(fieldClass, "h-11 min-w-0 flex-1 lg:w-48 lg:flex-none")} aria-label="Filtrar por status" value={filtroStatus} onChange={(e) => setFiltroStatus(e.target.value as typeof filtroStatus)}>
                  <option value="todas">Todos os status</option>
                  {statusFiltraveis.map((s) => (
                    <option key={s} value={s}>
                      {statusLabel[s]}
                    </option>
                  ))}
                </select>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="outline" size="icon" className="size-11 shrink-0" aria-label="Mais ações">
                      <MoreHorizontal />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem disabled={visiveis.length === 0} className="data-[disabled]:opacity-50" onSelect={exportarCSV}>
                      <Download /> Exportar CSV
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            )}
          </div>
          {campanhas.length === 0 ? (
            <div className="max-lg:rounded-mv max-lg:border max-lg:border-admin-border max-lg:bg-admin-card">
              <EmptyState illustration="chat" title="Nenhuma campanha ainda" description="Há modelos de mensagem prontos para começar." action={<Button variant="outline" className="h-11" onClick={abrirNova}>Criar a primeira</Button>} />
            </div>
          ) : visiveis.length === 0 ? (
            <div className="max-lg:rounded-mv max-lg:border max-lg:border-admin-border max-lg:bg-admin-card">
              <EmptyState illustration="chat" title="Nada encontrado" description="Nenhuma campanha bate com a busca ou o filtro." />
            </div>
          ) : (
            <>
              <ul className="space-y-2.5 lg:hidden">
                {visiveis.map((c) => (
                  <li key={c.id}>
                    <button type="button" onClick={() => setDetalhe(c)} className="block w-full rounded-mv border border-admin-border bg-admin-card px-3 py-2 text-left shadow-(--mv-sombra)">
                      <span className="block break-words border-b border-admin-border pb-2 font-extrabold">{c.nome}</span>
                      {[
                        ["Público", publicoLabel[c.publico_alvo]],
                        ["Tipo", tipoLabel[c.tipo]],
                        ["Alcançados", clientesDe(enviadosDe(c.id))],
                        ["Criada em", dataDe(c)],
                      ].map(([rotulo, valor]) => (
                        <span key={rotulo} className="flex items-center justify-between gap-3 py-1 text-sm">
                          <span className="text-xs text-admin-muted-foreground">{rotulo}</span>
                          <span className="min-w-0 text-right">{valor}</span>
                        </span>
                      ))}
                      <span className="flex items-center justify-between gap-3 py-1">
                        <span className="text-xs text-admin-muted-foreground">Status</span>
                        <Selo status={c.status} />
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
              <div className="hidden border-t border-admin-border lg:block">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="pl-5">Campanha</TableHead>
                      <TableHead>Tipo</TableHead>
                      <TableHead>Público</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Alcançados</TableHead>
                      <TableHead className="pr-5">Criada em</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {visiveis.map((c) => (
                      <TableRow
                        key={c.id}
                        className="cursor-pointer"
                        tabIndex={0}
                        aria-label={`Abrir campanha ${c.nome}`}
                        onClick={() => setDetalhe(c)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            setDetalhe(c);
                          }
                        }}
                      >
                        <TableCell className="pl-5 font-semibold">{c.nome}</TableCell>
                        <TableCell>{tipoLabel[c.tipo]}</TableCell>
                        <TableCell className="text-admin-muted-foreground">{publicoLabel[c.publico_alvo]}</TableCell>
                        <TableCell>
                          <Selo status={c.status} />
                        </TableCell>
                        <TableCell>{enviadosDe(c.id)}</TableCell>
                        <TableCell className="pr-5">{dataDe(c)}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </>
          )}
        </Panel>
      </div>

      <Dialog open={!!detalhe} onOpenChange={(v) => !v && setDetalhe(null)}>
        {detalhe && (
          <DialogContent className="max-w-lg content-start">
            <DialogHeader className="min-w-0 text-left">
              <DialogTitle className="break-words">{detalhe.nome}</DialogTitle>
              <DialogDescription>
                {tipoLabel[detalhe.tipo]} · {publicoLabel[detalhe.publico_alvo]}
                {detalhe.publico_alvo !== "aniversariantes" && ` (${clientesDe(tamanhoPublico[detalhe.publico_alvo])})`}
                {detalhe.canal && ` · ${canais.find((c) => c.id === detalhe.canal)?.label}`}
              </DialogDescription>
              <div>
                <Selo status={detalhe.status} />
              </div>
            </DialogHeader>
            <div className="whitespace-pre-wrap break-words rounded-md bg-admin-muted p-3 text-sm">{detalhe.mensagem || "Sem mensagem."}</div>
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="outline" className="h-11" onClick={() => abrirEdicao(detalhe)}>
                <Pencil /> Editar
              </Button>
              {acoesStatus[detalhe.status].map((a) => (
                <Button key={a.para} variant="outline" className="h-11" onClick={() => mudarStatus(detalhe, a.para)}>
                  {a.label}
                </Button>
              ))}
              <Button
                variant="ghost"
                className="ml-auto h-11 text-sit-erro"
                onClick={() => {
                  setExcluindo(detalhe);
                  setDetalhe(null);
                }}
              >
                <Trash2 /> Excluir
              </Button>
            </div>
            <div className="min-w-0">
              <EnviarCampanha
                key={detalhe.id}
                campanha={detalhe}
                lojaId={lojaId}
                clientes={clientes}
                envios={envios}
                comPush={comPushSet}
                onEnvio={(novos) => registrarEnvios(detalhe, novos)}
              />
            </div>
          </DialogContent>
        )}
      </Dialog>

      <Dialog open={modal} onOpenChange={setModal}>
        <DialogContent className="max-w-xl grid-cols-[minmax(0,1fr)]">
          <DialogHeader className="text-left">
            <DialogTitle>{editandoId ? "Editar campanha" : "Nova campanha"}</DialogTitle>
            <DialogDescription>Passo {passo} de 2: {passo === 1 ? "quem deve receber." : "a mensagem. O envio vem depois de salvar."}</DialogDescription>
          </DialogHeader>
          {passo === 1 ? (
            <div className="space-y-4">
              <fieldset>
                <legend className="mb-2 text-sm font-bold">Público</legend>
                <div className="grid gap-2 sm:grid-cols-2">
                  {publicos.map((p) => (
                    <button
                      key={p}
                      type="button"
                      aria-pressed={publico === p}
                      onClick={() => setPublico(p)}
                      className={cn("min-h-16 rounded-lg border p-3 text-left", publico === p ? "border-acao bg-destaque-suave text-navy" : "border-admin-border hover:bg-admin-muted")}
                    >
                      <span className="block text-sm font-bold">{publicoLabel[p]}</span>
                      <span className="block text-xs">
                        {p === "aniversariantes" ? "O cadastro não guarda data de nascimento" : `${clientesDe(tamanhoPublico[p])} hoje`}
                      </span>
                    </button>
                  ))}
                </div>
              </fieldset>
              {!editandoId && (
                <div>
                  <p className="mb-2 text-sm font-bold">Ou comece de um modelo pronto</p>
                  <ul className="divide-y divide-admin-border rounded-lg border border-admin-border">
                    {modelos.map((m) => (
                      <li key={m.titulo}>
                        <button type="button" onClick={() => usarModelo(m)} className="flex w-full items-center justify-between gap-3 px-3 py-2.5 text-left hover:bg-admin-muted">
                          <span className="min-w-0">
                            <span className="block text-sm font-bold">{m.titulo}</span>
                            <span className="block text-xs text-admin-muted-foreground">
                              {tipoLabel[m.tipo]} · {publicoLabel[m.publico]}
                            </span>
                            <span className="line-clamp-2 text-xs">{m.texto}</span>
                          </span>
                          <ChevronRight className="size-4 shrink-0" />
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-4">
              <p className="rounded-md bg-admin-muted px-3 py-2 text-sm">
                <b>{publicoLabel[publico]}</b>
                {publico !== "aniversariantes" && ` · ${clientesDe(tamanhoPublico[publico])}`}
              </p>
              <div>
                <Label htmlFor="camp-nome">Nome da campanha</Label>
                <Input id="camp-nome" className="mt-2" placeholder="Ex.: Promoção de fim de semana" value={nome} onChange={(e) => setNome(e.target.value)} />
              </div>
              <div>
                <Label htmlFor="camp-tipo">Tipo</Label>
                <select id="camp-tipo" className={cn(fieldClass, "mt-2 h-11")} value={tipo} onChange={(e) => setTipo(e.target.value as TipoCampanha)}>
                  {(Object.keys(tipoLabel) as TipoCampanha[]).map((t) => (
                    <option key={t} value={t}>
                      {tipoLabel[t]}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <p className="text-sm font-bold">Canal planejado</p>
                <div className="mt-2 grid grid-cols-3 gap-2">
                  {canais.map(({ id, Icon, label }) => (
                    <button
                      key={id}
                      type="button"
                      aria-pressed={canal === id}
                      onClick={() => setCanal(canal === id ? null : id)}
                      className={cn(
                        "flex min-h-11 flex-col items-center gap-1 rounded-md border p-2 text-xs font-bold",
                        canal === id ? "border-acao bg-destaque-suave text-navy" : "border-admin-border hover:bg-admin-muted",
                      )}
                    >
                      <Icon className="size-5" />
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            <div>
              <Label htmlFor="camp-msg">Mensagem</Label>
              <Textarea id="camp-msg" className="mt-2 min-h-28" placeholder="Escreva uma mensagem curta e convidativa..." value={mensagem} onChange={(e) => setMensagem(e.target.value)} />
              <div className="mt-2 flex items-center justify-between text-xs text-admin-muted-foreground">
                <button type="button" className="min-h-11 font-bold underline" onClick={() => setMensagem((m) => `${m}${m && !m.endsWith(" ") ? " " : ""}{nome}`)}>
                  + Inserir nome do cliente
                </button>
                <span className={cn(mensagem.length > 240 && "text-sit-erro")}>{mensagem.length} caracteres</span>
              </div>
              {mensagem.trim() && (
                <div className="mt-3 rounded-md bg-admin-muted p-3 text-sm">
                  <p className="mb-1 text-xs font-semibold text-admin-muted-foreground">Prévia (como a cliente Maria Silva recebe)</p>
                  {aplicarVariaveis(mensagem, "Maria Silva")}
                </div>
              )}
              <p className="mt-2 text-xs text-admin-muted-foreground">Push mostra só as primeiras linhas; mantenha curto.</p>
            </div>
          </div>
          )}
          <DialogFooter>
            <Button variant="outline" className="h-11" onClick={() => (passo === 1 ? setModal(false) : setPasso(1))}>
              {passo === 1 ? "Cancelar" : "Voltar"}
            </Button>
            {passo === 1 ? (
              <Button className="h-11" onClick={() => setPasso(2)}>
                Continuar <ChevronRight />
              </Button>
            ) : (
              <Button className="h-11" onClick={salvar} disabled={salvando || !nome.trim()}>
                {salvando ? "Salvando..." : editandoId ? "Salvar" : "Criar campanha"} <ChevronRight />
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <ConfirmarExclusao
        aberto={!!excluindo}
        titulo="Excluir campanha?"
        descricao={`"${excluindo?.nome ?? ""}" será apagada e não dá pra desfazer.`}
        onCancelar={() => setExcluindo(null)}
        onConfirmar={() => {
          if (excluindo) excluir(excluindo);
          setExcluindo(null);
        }}
      />
    </AppShell>
  );
}
