"use client";

import { useState } from "react";
import { useParams } from "next/navigation";
import { BellRing, ChevronRight, MessageCircle, Pencil, Plus, Send, Tag, Trash2, Users } from "lucide-react";
import { AppShell } from "@/components/admin/mesaviva/app-shell";
import { ConfirmarExclusao } from "@/components/admin/mesaviva/confirmar-exclusao";
import { EmptyState, PageHeader, Panel, PanelHeader, Segmented, StatusBadge } from "@/components/admin/mesaviva/shared";
import { Button } from "@/components/ui/shadcn/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/shadcn/dialog";
import { Input } from "@/components/ui/shadcn/input";
import { Label } from "@/components/ui/shadcn/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/shadcn/table";
import { Textarea } from "@/components/ui/shadcn/textarea";
import { useToast } from "@/components/ui/toast/toast-context";
import { cn } from "@/lib/cn";
import { atualizarCampanhaSupabase, criarCampanhaSupabase, removerCampanhaSupabase } from "@/lib/data/campanhas-admin-client";
import type { CanalCampanha, Campanha, PublicoCampanha, StatusCampanha, TipoCampanha } from "@/lib/data/campanhas-admin";

const canais: { id: CanalCampanha; Icon: typeof MessageCircle; label: string }[] = [
  { id: "whatsapp", Icon: MessageCircle, label: "WhatsApp" },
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
  tamanhoPublico,
}: {
  lojaId: string;
  nomeLoja: string;
  campanhasIniciais: Campanha[];
  tamanhoPublico: Record<PublicoCampanha, number>;
}) {
  const { lojaSlug } = useParams<{ lojaSlug: string }>();
  const { mostrarToast } = useToast();
  const [tab, setTab] = useState("Campanhas");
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

  const totalContatos = tamanhoPublico.todos;

  function abrirNova(modelo?: (typeof modelos)[number]) {
    setEditandoId(null);
    setNome(modelo?.titulo ?? "");
    setTipo(modelo?.tipo ?? "promocao");
    setPublico(modelo?.publico ?? "todos");
    setCanal(null);
    setMensagem(modelo?.texto ?? "");
    setModal(true);
  }

  function abrirEdicao(c: Campanha) {
    setEditandoId(c.id);
    setNome(c.nome);
    setTipo(c.tipo);
    setPublico(c.publico_alvo);
    setCanal(c.canal);
    setMensagem(c.mensagem ?? "");
    setDetalhe(null);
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
        mostrarToast("Campanha atualizada");
      } else {
        const nova = await criarCampanhaSupabase(lojaId, { nome: nome.trim(), tipo, publicoAlvo: publico, canal, mensagem: mensagem.trim() });
        setCampanhas((atual) => [nova, ...atual]);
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

  async function mudarStatus(c: Campanha, para: StatusCampanha) {
    try {
      const atualizada = await atualizarCampanhaSupabase(c.id, { status: para });
      setCampanhas((atual) => atual.map((x) => (x.id === c.id ? atualizada : x)));
      setDetalhe(atualizada);
      mostrarToast(`Campanha: ${statusLabel[para].toLowerCase()}`);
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

  return (
    <AppShell lojaSlug={lojaSlug} nomeLoja={nomeLoja}>
      <div className="space-y-6">
        <PageHeader
          title="Marketing"
          description="Crie campanhas que trazem seus clientes de volta."
          action={
            <Button onClick={() => abrirNova()}>
              <Plus /> Nova campanha
            </Button>
          }
        />

        <Segmented items={["Campanhas", "Mensagens", "Segmentos"]} value={tab} onChange={setTab} />

        {tab === "Campanhas" && (
          <>
            <div className="grid gap-4 sm:grid-cols-3">
              <Insight icon={<Users />} title={`${totalContatos} contato${totalContatos === 1 ? "" : "s"}`} text="Clientes que já pediram na loja" />
              <Insight icon={<Tag />} title={`${campanhas.length} campanha${campanhas.length === 1 ? "" : "s"}`} text="Criadas até agora" />
              <Insight icon={<MessageCircle />} title="Envio ainda não conectado" text="Campanhas ficam registradas; o disparo por WhatsApp/push ainda não está ligado" />
            </div>
            <Panel>
              <PanelHeader title="Campanhas" description="Clique numa campanha para ver a mensagem e mudar o status" />
              {campanhas.length === 0 ? (
                <EmptyState title="Nenhuma campanha ainda" description='Clique em "Nova campanha" ou use um modelo na aba Mensagens.' />
              ) : (
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="pl-5">Campanha</TableHead>
                        <TableHead>Tipo</TableHead>
                        <TableHead>Público</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead className="pr-5">Criada em</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {campanhas.map((c) => (
                        <TableRow key={c.id} className="cursor-pointer" onClick={() => setDetalhe(c)}>
                          <TableCell className="pl-5 font-semibold">{c.nome}</TableCell>
                          <TableCell>{tipoLabel[c.tipo]}</TableCell>
                          <TableCell className="text-admin-muted-foreground">{publicoLabel[c.publico_alvo]}</TableCell>
                          <TableCell>
                            <StatusBadge status={statusLabel[c.status]} />
                          </TableCell>
                          <TableCell className="pr-5">{new Date(c.criado_em).toLocaleDateString("pt-BR")}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}
            </Panel>
          </>
        )}

        {tab === "Mensagens" && (
          <Panel>
            <PanelHeader title="Modelos de mensagem" description="Escolha um modelo para começar uma campanha já com o texto pronto" />
            <div className="grid gap-4 p-5 sm:grid-cols-2">
              {modelos.map((m) => (
                <div key={m.titulo} className="flex flex-col justify-between gap-4 rounded-lg border border-admin-border p-4">
                  <div>
                    <p className="font-bold">{m.titulo}</p>
                    <p className="mt-1 text-xs text-admin-muted-foreground">
                      {tipoLabel[m.tipo]} · {publicoLabel[m.publico]}
                    </p>
                    <p className="mt-3 text-sm">{m.texto}</p>
                  </div>
                  <Button variant="outline" className="self-start" onClick={() => abrirNova(m)}>
                    Usar modelo <ChevronRight />
                  </Button>
                </div>
              ))}
            </div>
          </Panel>
        )}

        {tab === "Segmentos" && (
          <Panel>
            <PanelHeader title="Públicos" description="Quantos clientes cada público alcança hoje" />
            <div className="grid gap-4 p-5 sm:grid-cols-2">
              {(Object.keys(publicoLabel) as PublicoCampanha[]).map((p) => (
                <div key={p} className="rounded-lg border border-admin-border p-4">
                  <p className="text-sm text-admin-muted-foreground">{publicoLabel[p]}</p>
                  <p className="mt-1 text-2xl font-bold">{p === "aniversariantes" ? "-" : tamanhoPublico[p]}</p>
                  <p className="mt-1 text-xs text-admin-muted-foreground">
                    {p === "aniversariantes" ? "O cadastro não guarda data de nascimento" : `cliente${tamanhoPublico[p] === 1 ? "" : "s"}`}
                  </p>
                </div>
              ))}
            </div>
          </Panel>
        )}
      </div>

      <Dialog open={!!detalhe} onOpenChange={(v) => !v && setDetalhe(null)}>
        {detalhe && (
          <DialogContent className="max-w-lg">
            <DialogHeader className="text-left">
              <div className="flex flex-wrap items-center gap-2">
                <DialogTitle>{detalhe.nome}</DialogTitle>
                <StatusBadge status={statusLabel[detalhe.status]} />
              </div>
              <DialogDescription>
                {tipoLabel[detalhe.tipo]} · {publicoLabel[detalhe.publico_alvo]}
                {detalhe.publico_alvo !== "aniversariantes" && ` (${tamanhoPublico[detalhe.publico_alvo]} clientes)`}
                {detalhe.canal && ` · ${canais.find((c) => c.id === detalhe.canal)?.label}`}
              </DialogDescription>
            </DialogHeader>
            <div className="rounded-md bg-admin-muted p-4 text-sm">{detalhe.mensagem || "Sem mensagem."}</div>
            <p className="text-xs text-admin-muted-foreground">
              O envio ainda não está conectado: mudar o status só organiza a campanha, nenhuma mensagem é enviada aos clientes.
            </p>
            <DialogFooter className="flex-wrap gap-2 sm:justify-between">
              <div className="flex gap-2">
                <Button variant="outline" onClick={() => abrirEdicao(detalhe)}>
                  <Pencil /> Editar
                </Button>
                <Button variant="outline" className="text-admin-destructive" onClick={() => {
                    setExcluindo(detalhe);
                    setDetalhe(null);
                  }}>
                  <Trash2 /> Excluir
                </Button>
              </div>
              <div className="flex gap-2">
                {acoesStatus[detalhe.status].map((a) => (
                  <Button key={a.para} variant={a.para === "cancelada" ? "outline" : "default"} onClick={() => mudarStatus(detalhe, a.para)}>
                    {a.label}
                  </Button>
                ))}
              </div>
            </DialogFooter>
          </DialogContent>
        )}
      </Dialog>

      <Dialog open={modal} onOpenChange={setModal}>
        <DialogContent className="max-h-[92vh] max-w-xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editandoId ? "Editar campanha" : "Nova campanha"}</DialogTitle>
            <DialogDescription>Defina a mensagem e quem deve recebê-la.</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <Label>Nome da campanha</Label>
              <Input className="mt-2" placeholder="Ex.: Promoção de fim de semana" value={nome} onChange={(e) => setNome(e.target.value)} />
            </div>
            <div>
              <Label>Tipo</Label>
              <select className={cn(fieldClass, "mt-2")} value={tipo} onChange={(e) => setTipo(e.target.value as TipoCampanha)}>
                {(Object.keys(tipoLabel) as TipoCampanha[]).map((t) => (
                  <option key={t} value={t}>
                    {tipoLabel[t]}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <Label>Público</Label>
              <select className={cn(fieldClass, "mt-2")} value={publico} onChange={(e) => setPublico(e.target.value as PublicoCampanha)}>
                {Object.entries(publicoLabel).map(([id, label]) => (
                  <option key={id} value={id}>
                    {label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <Label>Canal planejado</Label>
              <div className="mt-2 grid grid-cols-3 gap-2">
                {canais.map(({ id, Icon, label }) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setCanal(canal === id ? null : id)}
                    className={cn(
                      "flex flex-col items-center gap-2 rounded-md border p-3 text-xs font-medium",
                      canal === id ? "border-admin-primary text-admin-primary" : "border-admin-border hover:border-admin-primary hover:text-admin-primary",
                    )}
                  >
                    <Icon className="size-5" />
                    {label}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <Label>Mensagem</Label>
              <Textarea className="mt-2 min-h-28" placeholder="Escreva uma mensagem curta e convidativa..." value={mensagem} onChange={(e) => setMensagem(e.target.value)} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setModal(false)}>
              Cancelar
            </Button>
            <Button onClick={salvar} disabled={salvando || !nome.trim()}>
              {salvando ? "Salvando..." : editandoId ? "Salvar" : "Criar campanha"} <ChevronRight />
            </Button>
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

function Insight({ icon, title, text }: { icon: React.ReactNode; title: string; text: string }) {
  return (
    <Panel className="flex items-center gap-4 p-4">
      <span className="grid size-10 shrink-0 place-items-center rounded-md bg-admin-primary-soft text-admin-primary">{icon}</span>
      <div className="min-w-0 flex-1">
        <p className="font-bold">{title}</p>
        <p className="text-xs text-admin-muted-foreground">{text}</p>
      </div>
    </Panel>
  );
}
