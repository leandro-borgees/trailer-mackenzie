"use client";

// Equipe da loja: quem administra, com qual papel. Relatório TeiFood x BigDim, item 13.
// Dono vê tudo; gerente/atendente só se veem na lista (sem botão de mexer em ninguém).
import { useEffect, useMemo, useState } from "react";
import { Check, Copy, Trash2, UserPlus, Users } from "lucide-react";
import { AppShell } from "@/components/admin/teifood/app-shell";
import { gruposNav } from "@/components/admin/teifood/nav";
import { PageHeader, Panel, PanelHeader } from "@/components/admin/teifood/shared";
import { ConfirmarExclusao } from "@/components/admin/teifood/confirmar-exclusao";
import { Button } from "@/components/ui/shadcn/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/shadcn/dialog";
import { Input } from "@/components/ui/shadcn/input";
import { Label } from "@/components/ui/shadcn/label";
import { useToast } from "@/components/ui/toast/toast-context";
import { convidarEquipeSupabase, listarEquipeSupabase, mudarPapelEquipeSupabase, removerDaEquipeSupabase, type MembroEquipe } from "@/lib/data/equipe-admin";

const fieldClass =
  "min-h-11 w-full rounded-md border border-admin-input bg-admin-card px-3 py-2 text-sm text-admin-foreground outline-none focus-visible:ring-2 focus-visible:ring-admin-ring";

const PAPEL_LABEL: Record<MembroEquipe["papel"], string> = { dono: "Dono", gerente: "Gerente", atendente: "Atendente", operador: "Operador" };
const PAPEL_DESCRICAO: Record<MembroEquipe["papel"], string> = {
  dono: "Acesso completo, inclusive financeiro e preços.",
  gerente: "Acesso completo, igual ao dono (menos gerenciar a equipe).",
  atendente: "Sem financeiro (Pagamentos, Finanças, Relatórios) e sem mudar preço de produto.",
  operador: "Gestor de pedidos simplificado: só o dia a dia de balcão/cozinha, nada de financeiro.",
};
// por que "Acréscimo de tempo" e "Relatórios" ficam no menu do operador, apesar de enxuto: os dois
// são só operacionais (ajustar a previsão de entrega, ver o que vendeu), sem preço nem dado financeiro
// — o resto (Finanças, Pagamentos, Equipe, Ajustes da loja) é bloqueado também no servidor, não só
// escondido do menu.
const JUSTIFICATIVA_OPERADOR =
  '"Acréscimo de tempo" e "Relatórios" ficam porque são só operacionais (ajustar previsão de entrega, ver vendas), sem preço nem dado financeiro.';

export function EquipeView({ lojaId, lojaSlug, nomeLoja, meuPapel }: { lojaId: string; lojaSlug: string; nomeLoja: string; meuPapel: "dono" | "gerente" | "atendente" | "operador" }) {
  const { mostrarToast } = useToast();
  const [equipe, setEquipe] = useState<MembroEquipe[] | null>(null);
  const [convidando, setConvidando] = useState(false);
  const [email, setEmail] = useState("");
  const [papelConvite, setPapelConvite] = useState<"gerente" | "atendente" | "operador">("atendente");
  const [enviando, setEnviando] = useState(false);
  const [link, setLink] = useState<string | null>(null);
  const [remover, setRemover] = useState<MembroEquipe | null>(null);
  const souDono = meuPapel === "dono";
  // prévia ao vivo do menu que esse papel veria na Gestão, pra quem convida saber o que a pessoa vai
  // enxergar antes de confirmar (mesma função que monta a barra lateral de verdade)
  const previaMenu = useMemo(() => gruposNav(lojaSlug, papelConvite).flatMap((g) => g.items.map((i) => i.label)), [lojaSlug, papelConvite]);

  const carregar = () => void listarEquipeSupabase(lojaId).then(setEquipe).catch(() => mostrarToast("Não consegui carregar a equipe.", "erro"));
  useEffect(carregar, [lojaId]); // eslint-disable-line react-hooks/exhaustive-deps

  async function convidar() {
    setEnviando(true);
    try {
      const novoLink = await convidarEquipeSupabase(lojaSlug, email, papelConvite);
      setLink(novoLink);
    } catch (e) {
      mostrarToast(e instanceof Error ? e.message : "Não deu pra gerar o convite.", "erro");
    } finally {
      setEnviando(false);
    }
  }

  async function mudarPapel(membro: MembroEquipe, papel: MembroEquipe["papel"]) {
    try {
      await mudarPapelEquipeSupabase(lojaId, membro.perfil_id, papel);
      carregar();
      mostrarToast(`${membro.nome} agora é ${PAPEL_LABEL[papel].toLowerCase()}.`);
    } catch (e) {
      mostrarToast(e instanceof Error ? e.message : "Não deu pra mudar o papel.", "erro");
    }
  }

  async function confirmarRemover() {
    if (!remover) return;
    try {
      await removerDaEquipeSupabase(lojaId, remover.perfil_id);
      setRemover(null);
      carregar();
      mostrarToast(`${remover.nome} saiu da equipe.`);
    } catch (e) {
      mostrarToast(e instanceof Error ? e.message : "Não deu pra remover.", "erro");
    }
  }

  return (
    <AppShell lojaSlug={lojaSlug} nomeLoja={nomeLoja}>
      <PageHeader title="Equipe" description="Quem administra a loja e com qual papel." />
      <Panel>
        <PanelHeader
          title="Pessoas"
          icone={<Users />}
          action={
            souDono ? (
              <Button
                className="h-10"
                onClick={() => {
                  setEmail("");
                  setPapelConvite("atendente");
                  setLink(null);
                  setConvidando(true);
                }}
              >
                <UserPlus /> Convidar
              </Button>
            ) : undefined
          }
        />
        <div className="divide-y divide-admin-border">
          {equipe === null ? (
            <p className="p-4 text-sm text-admin-muted-foreground">Carregando…</p>
          ) : equipe.length === 0 ? (
            <p className="p-4 text-sm text-admin-muted-foreground">Ninguém administra essa loja ainda.</p>
          ) : (
            equipe.map((m) => (
              <div key={m.perfil_id} className="flex flex-wrap items-center justify-between gap-3 p-4">
                <div>
                  <p className="text-sm font-semibold text-admin-foreground">
                    {m.nome} {m.sobrenome} {m.eh_voce && <span className="font-normal text-admin-muted-foreground">(você)</span>}
                  </p>
                  <p className="text-xs text-admin-muted-foreground">{m.email}</p>
                </div>
                <div className="flex items-center gap-2">
                  {souDono && !m.eh_voce ? (
                    <select className={`${fieldClass} w-auto min-h-9 py-1`} value={m.papel} onChange={(e) => mudarPapel(m, e.target.value as MembroEquipe["papel"])}>
                      <option value="dono">Dono</option>
                      <option value="gerente">Gerente</option>
                      <option value="atendente">Atendente</option>
                      <option value="operador">Operador</option>
                    </select>
                  ) : (
                    <span className="rounded bg-admin-muted px-2 py-1 text-xs font-bold text-admin-muted-foreground">{PAPEL_LABEL[m.papel]}</span>
                  )}
                  {souDono && !m.eh_voce && (
                    <Button variant="outline" size="icon" className="h-9 w-9" onClick={() => setRemover(m)} aria-label={`Remover ${m.nome}`}>
                      <Trash2 />
                    </Button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      </Panel>

      <Dialog open={convidando} onOpenChange={setConvidando}>
        <DialogContent className="max-w-sm sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Convidar pra equipe</DialogTitle>
          </DialogHeader>
          {link ? (
            <div className="space-y-3">
              <p className="text-sm text-admin-muted-foreground">Manda esse link pra pessoa. Ela cria a conta (ou entra na que já tem) e vira {PAPEL_LABEL[papelConvite].toLowerCase()} da loja.</p>
              <div className="flex gap-2">
                <Input readOnly value={link} className="h-11" />
                <Button
                  variant="outline"
                  size="icon"
                  className="h-11 w-11 shrink-0"
                  onClick={() => {
                    navigator.clipboard.writeText(link);
                    mostrarToast("Link copiado.");
                  }}
                  aria-label="Copiar link"
                >
                  <Copy />
                </Button>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="equipe-email">E-mail da pessoa</Label>
                <Input id="equipe-email" type="email" className="h-11" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="nome@email.com" />
              </div>
              <div className="space-y-1.5">
                <Label>Papel</Label>
                <div className="space-y-2">
                  {(["gerente", "atendente", "operador"] as const).map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => setPapelConvite(p)}
                      className={`flex w-full items-start gap-3 rounded-lg border p-3 text-left text-sm transition-colors ${papelConvite === p ? "border-admin-ring bg-admin-accent" : "border-admin-border hover:bg-admin-muted"}`}
                    >
                      <span
                        className={`mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full border-2 ${papelConvite === p ? "border-admin-ring bg-admin-ring text-white" : "border-admin-border"}`}
                      >
                        {papelConvite === p && <Check className="size-3" />}
                      </span>
                      <span>
                        <span className="block font-semibold">{PAPEL_LABEL[p]}</span>
                        <span className="block text-xs text-admin-muted-foreground">{PAPEL_DESCRICAO[p]}</span>
                      </span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="rounded-lg bg-admin-muted p-3">
                <p className="mb-1.5 text-xs font-bold text-admin-muted-foreground">
                  Menu que {PAPEL_LABEL[papelConvite].toLowerCase()} vai ver na Gestão:
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {previaMenu.map((item) => (
                    <span key={item} className="rounded-full bg-admin-card px-2 py-1 text-xs font-semibold text-admin-foreground">
                      {item}
                    </span>
                  ))}
                </div>
                {papelConvite === "operador" && <p className="mt-2 text-xs text-admin-muted-foreground">{JUSTIFICATIVA_OPERADOR}</p>}
              </div>
            </div>
          )}
          <DialogFooter>
            {link ? (
              <Button className="h-11 w-full" onClick={() => setConvidando(false)}>
                Pronto
              </Button>
            ) : (
              <Button className="h-11 w-full" disabled={!email || enviando} onClick={convidar}>
                {enviando ? "Gerando…" : "Gerar convite"}
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmarExclusao
        aberto={remover !== null}
        titulo={`Remover ${remover?.nome ?? ""} da equipe?`}
        descricao="A pessoa perde o acesso à Gestão dessa loja na hora."
        rotulo="Remover"
        onCancelar={() => setRemover(null)}
        onConfirmar={confirmarRemover}
      />
    </AppShell>
  );
}
