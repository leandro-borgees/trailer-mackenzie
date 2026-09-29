"use client";

// Tela "Financeiro": onde o lojista solicita saque do saldo disponível.
// Provisório — hoje o saque é só um registro (a transferência de verdade
// acontece fora do app); quando a carteira digital existir isso muda.
import { useState, type FormEvent } from "react";
import { useParams } from "next/navigation";
import { Plus, Wallet, Clock, CheckCircle2, X } from "lucide-react";
import { AppShell } from "@/components/admin/mesaviva/app-shell";
import { EmptyState, KpiCard, PageHeader, Panel, PanelHeader, StatusBadge } from "@/components/admin/mesaviva/shared";
import { Button } from "@/components/ui/shadcn/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/shadcn/dialog";
import { Input } from "@/components/ui/shadcn/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/shadcn/table";
import { useToast } from "@/components/ui/toast/toast-context";
import { formatDataHora, formatMoney } from "@/lib/format";
import { solicitarSaqueSupabase, cancelarSaqueSupabase } from "@/lib/data/saques-admin";
import type { Saque, StatusSaque } from "@/lib/data/saques";

const statusLabel: Record<StatusSaque, string> = {
  solicitado: "Solicitado",
  processando: "Processando",
  concluido: "Concluído",
  rejeitado: "Rejeitado",
  cancelado: "Cancelado",
};

export function FinanceiroView({
  lojaId,
  nomeLoja,
  disponivelInicial,
  saquesIniciais,
}: {
  lojaId: string;
  nomeLoja: string;
  disponivelInicial: number;
  saquesIniciais: Saque[];
}) {
  const { lojaSlug } = useParams<{ lojaSlug: string }>();
  const { mostrarToast } = useToast();
  const [disponivel, setDisponivel] = useState(disponivelInicial);
  const [saques, setSaques] = useState(saquesIniciais);
  const [modalAberto, setModalAberto] = useState(false);
  const [valor, setValor] = useState("");
  const [enviando, setEnviando] = useState(false);

  const emProcessamento = saques.filter((s) => s.status === "solicitado" || s.status === "processando").reduce((s, x) => s + x.valor, 0);
  const jaSacado = saques.filter((s) => s.status === "concluido").reduce((s, x) => s + x.valor, 0);

  async function solicitar(e: FormEvent) {
    e.preventDefault();
    const valorNum = Number(valor.replace(",", "."));
    if (!(valorNum > 0)) return;
    if (valorNum > disponivel) {
      mostrarToast("Esse valor é maior que o disponível pra saque.", "erro");
      return;
    }
    setEnviando(true);
    try {
      const novo = await solicitarSaqueSupabase(lojaId, valorNum);
      setSaques((atual) => [novo, ...atual]);
      setDisponivel((atual) => atual - valorNum);
      setValor("");
      setModalAberto(false);
      mostrarToast("Solicitação de saque enviada!");
    } catch (err) {
      console.error(err);
      mostrarToast("Não deu pra solicitar o saque. Tente de novo.", "erro");
    } finally {
      setEnviando(false);
    }
  }

  async function cancelar(s: Saque) {
    const anterior = saques;
    setSaques((atual) => atual.map((x) => (x.id === s.id ? { ...x, status: "cancelado" } : x)));
    setDisponivel((atual) => atual + s.valor);
    try {
      await cancelarSaqueSupabase(s.id);
      mostrarToast("Solicitação cancelada");
    } catch (err) {
      setSaques(anterior);
      setDisponivel((atual) => atual - s.valor);
      console.error(err);
      mostrarToast("Não deu pra cancelar. Tente de novo.", "erro");
    }
  }

  return (
    <AppShell lojaSlug={lojaSlug} nomeLoja={nomeLoja}>
      <div className="space-y-6">
        <PageHeader
          title="Financeiro"
          description="Acompanhe seu saldo e solicite o saque do seu dinheiro."
          action={
            <Button onClick={() => setModalAberto(true)} disabled={disponivel <= 0}>
              <Plus /> Nova solicitação
            </Button>
          }
        />

        <div className="grid gap-4 sm:grid-cols-3">
          <KpiCard label="Disponível para saque" value={formatMoney(Math.max(disponivel, 0))} caption="pronto pra solicitar" icon={<Wallet />} tone="primary" />
          <KpiCard label="Em processamento" value={formatMoney(emProcessamento)} caption="aguardando ou em andamento" icon={<Clock />} />
          <KpiCard label="Já sacado" value={formatMoney(jaSacado)} caption="concluído até agora" icon={<CheckCircle2 />} />
        </div>

        <Panel>
          <PanelHeader title="Solicitações de saque" description={`${saques.length} no total`} />
          {saques.length === 0 ? (
            <EmptyState title="Nenhuma solicitação ainda" description="Use o botão acima pra pedir seu primeiro saque." />
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="pl-5">Data</TableHead>
                    <TableHead>Valor</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="pr-5 text-right">Ação</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {saques.map((s) => (
                    <TableRow key={s.id}>
                      <TableCell className="pl-5 text-admin-muted-foreground">{formatDataHora(s.criado_em)}</TableCell>
                      <TableCell className="font-semibold">{formatMoney(s.valor)}</TableCell>
                      <TableCell>
                        <StatusBadge status={statusLabel[s.status]} />
                      </TableCell>
                      <TableCell className="pr-5 text-right">
                        {s.status === "solicitado" && (
                          <Button variant="ghost" size="sm" className="text-admin-destructive" onClick={() => cancelar(s)}>
                            <X className="size-4" /> Cancelar
                          </Button>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </Panel>
      </div>

      <Dialog open={modalAberto} onOpenChange={setModalAberto}>
        <DialogContent className="max-w-md">
          <DialogHeader className="text-left">
            <DialogTitle>Nova solicitação de saque</DialogTitle>
            <DialogDescription>Você tem {formatMoney(Math.max(disponivel, 0))} disponível pra saque.</DialogDescription>
          </DialogHeader>
          <form onSubmit={solicitar} className="grid gap-4">
            <div>
              <label htmlFor="valor-saque" className="mb-1.5 block text-xs font-bold text-admin-muted-foreground">
                Valor do saque (R$)
              </label>
              <Input
                id="valor-saque"
                type="number"
                step="0.01"
                min="0.01"
                max={disponivel}
                value={valor}
                onChange={(e) => setValor(e.target.value)}
                placeholder="0,00"
                autoFocus
              />
            </div>
            <DialogFooter className="gap-2">
              <Button type="button" variant="outline" className="h-11" onClick={() => setModalAberto(false)}>
                Cancelar
              </Button>
              <Button type="submit" className="h-11" disabled={enviando || !(Number(valor.replace(",", ".")) > 0)}>
                {enviando ? "Enviando..." : "Solicitar saque"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </AppShell>
  );
}
