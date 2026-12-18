"use client";

// Integrações com apps de delivery. O iFood é real (conexão por código de
// vínculo, ver src/lib/ifood); os demais apps ainda só registram interesse.
import { Painel99Food } from "./Painel99Food";
import { useParams } from "next/navigation";
import { Bike, ShoppingBag, Users, type LucideIcon } from "lucide-react";
import { AppShell } from "@/components/admin/mesaviva/app-shell";
import { PageHeader, Panel, PanelHeader } from "@/components/admin/mesaviva/shared";
import { useToast } from "@/components/ui/toast/toast-context";
import type { IntegracaoLoja } from "@/lib/data/integracoes";
import { PainelIfood } from "./PainelIfood";

// Apps que ainda não têm integração — clicar só manda um "pedido de interesse".
const outrosApps: { nome: string; Icone: LucideIcon }[] = [
  { nome: "Bigdim", Icone: ShoppingBag },
  { nome: "Consumer", Icone: Users },
  { nome: "Rappi", Icone: Bike },
];

export function IntegracoesView({
  nomeLoja,
  lojaId,
  ifood,
  multiplasContas = false,
  comCatalogo = true,
  comMerchant = true,
  food99 = null,
}: {
  food99?: { contas: IntegracaoLoja[]; lojaDeTeste: boolean } | null;
  nomeLoja: string;
  lojaId: string;
  ifood: IntegracaoLoja[];
  /** o banco já aceita 2+ contas do mesmo canal na loja */
  multiplasContas?: boolean;
  // módulos do iFood liberados no app em uso (ver src/lib/ifood/modulos.ts); sem eles a função some da tela
  comCatalogo?: boolean;
  comMerchant?: boolean;
}) {
  const { lojaSlug } = useParams<{ lojaSlug: string }>();
  const { mostrarToast } = useToast();

  return (
    <AppShell lojaSlug={lojaSlug} nomeLoja={nomeLoja}>
      <div className="space-y-6">
        <PageHeader title="Integrações" description="Conecte a loja a apps de delivery." />

        <PainelIfood lojaId={lojaId} contas={ifood} multiplasContas={multiplasContas} comCatalogo={comCatalogo} comMerchant={comMerchant} />

        {food99 ? <Painel99Food lojaId={lojaId} lojaDeTeste={food99.lojaDeTeste} contas={food99.contas} multiplasContas={multiplasContas} /> : (
        <Panel>
          <PanelHeader
            eyebrow="Delivery" title="99Food"
            description="Receba os pedidos da 99Food no mesmo painel."
            action={<span className="inline-flex items-center rounded-full bg-admin-muted px-2.5 py-1 text-xs font-semibold text-admin-muted-foreground">Em preparação</span>}
          />
          <div className="space-y-2 p-5">
            <p className="text-sm text-admin-foreground">
              Estamos aguardando a liberação do acesso à API pela 99Food (contrato e qualificação). Assim que sair, você conecta a
              loja por aqui, como no iFood.
            </p>
            <p className="text-xs text-admin-muted-foreground">
              Para usar, sua loja também precisa estar cadastrada como cliente da 99Food.
            </p>
          </div>
        </Panel>
        )}

        <Panel>
          <PanelHeader
            eyebrow="Delivery" title="Keeta"
            description="Receba os pedidos da Keeta no mesmo painel."
            action={<span className="inline-flex items-center rounded-full bg-admin-muted px-2.5 py-1 text-xs font-semibold text-admin-muted-foreground">Em preparação</span>}
          />
          <div className="space-y-2 p-5">
            <p className="text-sm text-admin-foreground">
              Estamos aguardando a liberação do acesso à API pela Keeta. Assim que sair, você conecta a loja por aqui.
            </p>
            <p className="text-xs text-admin-muted-foreground">
              A Keeta ainda está em expansão no Brasil; a disponibilidade depende da sua região.
            </p>
          </div>
        </Panel>

        <Panel>
          <PanelHeader eyebrow="Em breve" title="Outros apps de delivery" description="Solicite uma integração clicando no ícone do app" />
          <div className="grid grid-cols-2 gap-4 p-5 sm:grid-cols-3">
            {outrosApps.map(({ nome, Icone }) => (
              <button
                key={nome}
                type="button"
                onClick={() => mostrarToast(`Solicitação de integração com ${nome} enviada!`)}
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
      </div>
    </AppShell>
  );
}
