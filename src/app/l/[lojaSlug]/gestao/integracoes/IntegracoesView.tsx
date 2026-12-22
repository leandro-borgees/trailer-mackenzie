"use client";

// Integrações com apps de delivery. O iFood é real (conexão por código de
// vínculo, ver src/lib/ifood); os demais apps ainda só registram interesse.
import { Painel99Food } from "./Painel99Food";
import { useState, type ReactNode } from "react";
import { useParams } from "next/navigation";
import { ArrowLeft, Bike, ChevronRight, ShoppingBag, Users, type LucideIcon } from "lucide-react";
import { AppShell } from "@/components/admin/mesaviva/app-shell";
import { FUNDO_SITUACAO, PageHeader, Panel, PanelHeader, type Situacao } from "@/components/admin/mesaviva/shared";
import { useToast } from "@/components/ui/toast/toast-context";
import { cn } from "@/lib/cn";
import type { IntegracaoLoja } from "@/lib/data/integracoes";
import { PainelIfood } from "./PainelIfood";

// Apps que ainda não têm integração — clicar só manda um "pedido de interesse".
const outrosApps: { nome: string; Icone: LucideIcon }[] = [
  { nome: "Bigdim", Icone: ShoppingBag },
  { nome: "Consumer", Icone: Users },
  { nome: "Rappi", Icone: Bike },
];

type Canal = "ifood" | "99food" | "keeta" | "outros";

/** Situação do canal, sempre com a palavra junto da cor. */
function estadoDasContas(contas: IntegracaoLoja[]): { texto: string; situacao: Situacao } {
  if (contas.some((c) => c.status === "erro")) return { texto: "Com erro", situacao: "erro" };
  if (contas.some((c) => c.status === "conectada")) return { texto: "Conectado", situacao: "pronto" };
  return { texto: "Não conectado", situacao: "concluido" };
}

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

  // no celular a lista abre primeiro; no computador o iFood já aparece ao lado
  const [canal, setCanal] = useState<Canal | null>(null);
  const atual = canal ?? "ifood";
  const emPreparo: { texto: string; situacao: Situacao } = { texto: "Em preparação", situacao: "concluido" };
  const canais: { id: Canal; nome: string; estado?: { texto: string; situacao: Situacao } }[] = [
    { id: "ifood", nome: "iFood", estado: estadoDasContas(ifood) },
    { id: "99food", nome: "99Food", estado: food99 ? estadoDasContas(food99.contas) : emPreparo },
    { id: "keeta", nome: "Keeta", estado: emPreparo },
    { id: "outros", nome: "Outros apps" },
  ];
  const painel = (id: Canal, conteudo: ReactNode) => <div hidden={atual !== id}>{conteudo}</div>;

  return (
    <AppShell lojaSlug={lojaSlug} nomeLoja={nomeLoja}>
      <div className="space-y-4">
        <PageHeader title="Integrações" description="Conecte a loja a apps de delivery." />

        <div className="grid items-start gap-4 xl:grid-cols-[220px_minmax(0,1fr)]">
          <nav aria-label="Canais" className={cn("overflow-hidden rounded-xl border border-admin-border bg-admin-card", canal && "hidden xl:block")}>
            {canais.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => setCanal(c.id)}
                aria-current={atual === c.id ? "true" : undefined}
                className={cn("flex min-h-14 w-full items-center gap-2 border-b border-admin-border px-3 py-2 text-left last:border-0 hover:bg-admin-muted", atual === c.id && "xl:bg-admin-muted")}
              >
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-extrabold">{c.nome}</span>
                  {c.estado && <span className={cn("mt-0.5 inline-block rounded-full px-2 py-0.5 text-xs font-bold", FUNDO_SITUACAO[c.estado.situacao])}>{c.estado.texto}</span>}
                </span>
                <ChevronRight className="size-4 text-admin-muted-foreground xl:hidden" />
              </button>
            ))}
          </nav>

          {/* os canais ficam montados: trocar não perde código de vínculo nem o que foi digitado */}
          <div className={cn("min-w-0", !canal && "hidden xl:block")}>
            <button type="button" onClick={() => setCanal(null)} className="mb-2 flex min-h-11 items-center gap-2 text-sm font-bold xl:hidden">
              <ArrowLeft className="size-4" /> Todos os canais
            </button>
            {painel("ifood", <PainelIfood lojaId={lojaId} contas={ifood} multiplasContas={multiplasContas} comCatalogo={comCatalogo} comMerchant={comMerchant} />)}
            {painel(
              "99food",
              food99 ? (
                <Painel99Food lojaId={lojaId} lojaDeTeste={food99.lojaDeTeste} contas={food99.contas} multiplasContas={multiplasContas} />
              ) : (
        <Panel>
          <PanelHeader
            title="99Food"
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
              ),
            )}
            {painel(
              "keeta",
        <Panel>
          <PanelHeader
            title="Keeta"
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
        </Panel>,
            )}
            {painel(
              "outros",
        <Panel>
          <PanelHeader title="Outros apps de delivery" description="Toque no app para solicitar a integração" />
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
        </Panel>,
            )}
          </div>
        </div>
      </div>
    </AppShell>
  );
}
