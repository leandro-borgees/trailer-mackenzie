"use client";

// Integrações com apps de delivery. Por enquanto só visual: solicitar uma
// integração mostra um aviso, "Minhas integrações" é estado local (não
// persiste nem liga em nada de verdade ainda).
import { useState } from "react";
import { useParams } from "next/navigation";
import { Bike, ShoppingBag, Users, type LucideIcon } from "lucide-react";
import { AppShell } from "@/components/admin/mesaviva/app-shell";
import { PageHeader, Panel, PanelHeader, StatusBadge } from "@/components/admin/mesaviva/shared";
import { Switch } from "@/components/ui/shadcn/switch";
import { useToast } from "@/components/ui/toast/toast-context";

// Catálogo de apps de delivery pra solicitar — clicar só manda um "pedido de
// interesse" (nada é conectado de verdade ainda).
const catalogoDelivery: { nome: string; Icone: LucideIcon }[] = [
  { nome: "iFood", Icone: Bike },
  { nome: "Bigdim", Icone: ShoppingBag },
  { nome: "Consumer", Icone: Users },
  { nome: "Rappi", Icone: Bike },
];

interface MinhaIntegracao {
  nome: string;
  Icone: LucideIcon;
  ativo: boolean;
}

const minhasIniciais: MinhaIntegracao[] = [
  { nome: "iFood", Icone: Bike, ativo: true },
  { nome: "Bigdim", Icone: ShoppingBag, ativo: true },
  { nome: "Consumer", Icone: Users, ativo: false },
];

export function IntegracoesView({ nomeLoja }: { nomeLoja: string }) {
  const { lojaSlug } = useParams<{ lojaSlug: string }>();
  const { mostrarToast } = useToast();
  const [minhas, setMinhas] = useState(minhasIniciais);

  function alternar(nome: string) {
    setMinhas((atual) => atual.map((m) => (m.nome === nome ? { ...m, ativo: !m.ativo } : m)));
  }

  function solicitar(nome: string) {
    mostrarToast(`Solicitação de integração com ${nome} enviada!`);
  }

  return (
    <AppShell lojaSlug={lojaSlug} nomeLoja={nomeLoja}>
      <div className="space-y-6">
        <PageHeader title="Integrações" description="Conecte o cardápio a apps de delivery." />

        <Panel>
          <PanelHeader title="Apps de delivery" description="Solicite uma integração clicando no ícone do app" />
          <div className="grid grid-cols-2 gap-4 p-5 sm:grid-cols-4">
            {catalogoDelivery.map(({ nome, Icone }) => (
              <button
                key={nome}
                type="button"
                onClick={() => solicitar(nome)}
                className="flex flex-col items-center gap-2 rounded-lg border border-admin-border p-4 text-center transition-colors hover:border-admin-primary hover:bg-admin-muted/50"
              >
                <span className="grid size-12 place-items-center rounded-xl bg-admin-primary-soft text-admin-primary">
                  <Icone className="size-6" />
                </span>
                <span className="text-sm font-semibold text-admin-foreground">{nome}</span>
              </button>
            ))}
          </div>
        </Panel>

        <Panel>
          <PanelHeader title="Minhas integrações" description="Ative ou desative quando quiser" />
          <div className="divide-y divide-admin-border">
            {minhas.map(({ nome, Icone, ativo }) => (
              <div key={nome} className="flex items-center gap-3 px-5 py-3.5">
                <Switch checked={ativo} onCheckedChange={() => alternar(nome)} aria-label={`Ativar ${nome}`} />
                <span className="grid size-9 shrink-0 place-items-center rounded-md bg-admin-primary-soft text-admin-primary">
                  <Icone className="size-4" />
                </span>
                <span className="min-w-0 flex-1 truncate font-semibold text-admin-foreground">{nome}</span>
                <StatusBadge status={ativo ? "Ativo" : "Inativo"} />
              </div>
            ))}
          </div>
        </Panel>
      </div>
    </AppShell>
  );
}
