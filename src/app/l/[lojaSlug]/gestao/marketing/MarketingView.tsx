"use client";

import { useState } from "react";
import { useParams } from "next/navigation";
import { BellRing, ChevronRight, MessageCircle, Plus, Send, Tag, Users } from "lucide-react";
import { AppShell } from "@/components/admin/mesaviva/app-shell";
import { EmptyState, PageHeader, Panel, PanelHeader, Segmented, StatusBadge } from "@/components/admin/mesaviva/shared";
import { Button } from "@/components/ui/shadcn/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/shadcn/dialog";
import { Input } from "@/components/ui/shadcn/input";
import { Label } from "@/components/ui/shadcn/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/shadcn/table";
import { Textarea } from "@/components/ui/shadcn/textarea";
import { cn } from "@/lib/cn";
import { criarCampanhaSupabase } from "@/lib/data/campanhas-admin-client";
import type { CanalCampanha, Campanha, PublicoCampanha, TipoCampanha } from "@/lib/data/campanhas-admin";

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

const statusLabel: Record<Campanha["status"], string> = {
  rascunho: "Rascunho",
  agendada: "Agendada",
  ativa: "Ativa",
  concluida: "Concluída",
  cancelada: "Cancelada",
};

const fieldClass =
  "w-full rounded-md border border-admin-input bg-admin-card px-3 py-2 text-sm text-admin-foreground placeholder:text-admin-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-admin-ring";

export function MarketingView({
  lojaId,
  nomeLoja,
  campanhasIniciais,
  totalContatos,
}: {
  lojaId: string;
  nomeLoja: string;
  campanhasIniciais: Campanha[];
  totalContatos: number;
}) {
  const { lojaSlug } = useParams<{ lojaSlug: string }>();
  const [tab, setTab] = useState("Campanhas");
  const [modal, setModal] = useState(false);
  const [campanhas, setCampanhas] = useState(campanhasIniciais);
  const [salvando, setSalvando] = useState(false);

  const [nome, setNome] = useState("");
  const [tipo, setTipo] = useState<TipoCampanha>("promocao");
  const [publico, setPublico] = useState<PublicoCampanha>("todos");
  const [canal, setCanal] = useState<CanalCampanha | null>(null);
  const [mensagem, setMensagem] = useState("");

  function limparFormulario() {
    setNome("");
    setTipo("promocao");
    setPublico("todos");
    setCanal(null);
    setMensagem("");
  }

  async function salvar() {
    if (!nome.trim()) return;
    setSalvando(true);
    try {
      const nova = await criarCampanhaSupabase(lojaId, { nome: nome.trim(), tipo, publicoAlvo: publico, canal, mensagem: mensagem.trim() });
      setCampanhas((atual) => [nova, ...atual]);
      setModal(false);
      limparFormulario();
    } catch (e) {
      console.error(e);
    } finally {
      setSalvando(false);
    }
  }

  return (
    <AppShell lojaSlug={lojaSlug} nomeLoja={nomeLoja}>
      <div className="space-y-6">
        <PageHeader
          title="Marketing"
          description="Crie relacionamentos que trazem seus clientes de volta."
          action={
            <Button onClick={() => setModal(true)}>
              <Plus /> Nova campanha
            </Button>
          }
        />

        <Segmented items={["Campanhas", "Mensagens", "Segmentos"]} value={tab} onChange={setTab} />

        {tab === "Campanhas" ? (
          <>
            <div className="grid gap-4 sm:grid-cols-3">
              <Insight icon={<Users />} title={`${totalContatos} contato${totalContatos === 1 ? "" : "s"}`} text="Clientes que já pediram na loja" />
              <Insight icon={<Tag />} title={`${campanhas.length} campanha${campanhas.length === 1 ? "" : "s"}`} text="Criadas até agora" />
              <Insight icon={<MessageCircle />} title="Ainda não rastreado" text="Abertura e receita por campanha dependem do envio real (WhatsApp/push), ainda não conectado" />
            </div>
            <Panel>
              <PanelHeader title="Campanhas" description="Acompanhe suas ações de relacionamento" />
              {campanhas.length === 0 ? (
                <EmptyState title="Nenhuma campanha ainda" description='Clique em "Nova campanha" pra criar a primeira.' />
              ) : (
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
                      <TableRow key={c.id}>
                        <TableCell className="pl-5 font-semibold">{c.nome}</TableCell>
                        <TableCell className="capitalize">{c.tipo}</TableCell>
                        <TableCell className="text-admin-muted-foreground">{publicoLabel[c.publico_alvo]}</TableCell>
                        <TableCell>
                          <StatusBadge status={statusLabel[c.status]} />
                        </TableCell>
                        <TableCell className="pr-5">{new Date(c.criado_em).toLocaleDateString("pt-BR")}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </Panel>
          </>
        ) : (
          <Panel>
            <EmptyState
              title={tab}
              description={tab === "Mensagens" ? "Organize modelos para WhatsApp, push e notificações." : "Crie públicos a partir do comportamento dos seus clientes."}
            />
          </Panel>
        )}
      </div>

      <Dialog open={modal} onOpenChange={setModal}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>Nova campanha</DialogTitle>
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
                <option value="promocao">Promoção</option>
                <option value="recuperacao">Recuperação</option>
                <option value="novidade">Novidade</option>
                <option value="relacionamento">Relacionamento</option>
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
              {salvando ? "Salvando..." : "Criar campanha"} <ChevronRight />
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AppShell>
  );
}

function Insight({ icon, title, text }: { icon: React.ReactNode; title: string; text: string }) {
  return (
    <Panel className="flex items-center gap-4 p-4">
      <span className="grid size-10 shrink-0 place-items-center rounded-md bg-admin-primary-soft text-admin-primary">{icon}</span>
      <div>
        <p className="font-bold">{title}</p>
        <p className="text-xs text-admin-muted-foreground">{text}</p>
      </div>
    </Panel>
  );
}
