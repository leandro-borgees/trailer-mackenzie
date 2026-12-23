"use client";

// Integrações com apps de delivery. O iFood é real (conexão por código de
// vínculo, ver src/lib/ifood); os demais apps ainda só registram interesse.
import { Painel99Food } from "./Painel99Food";
import { useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { Bike, ShoppingBag, Users, type LucideIcon } from "lucide-react";
import { AppShell } from "@/components/admin/mesaviva/app-shell";
import { OrigemBadge } from "@/components/admin/mesaviva/origem-badge";
import { FUNDO_SITUACAO, PageHeader, Panel, PanelHeader, type Situacao } from "@/components/admin/mesaviva/shared";
import { Button } from "@/components/ui/shadcn/button";
import { useToast } from "@/components/ui/toast/toast-context";
import { cn } from "@/lib/cn";
import type { IntegracaoLoja } from "@/lib/data/integracoes";
import { haQuanto, PainelIfood } from "./PainelIfood";

// Apps que ainda não têm integração — clicar só manda um "pedido de interesse".
const outrosApps: { nome: string; Icone: LucideIcon }[] = [
  { nome: "Bigdim", Icone: ShoppingBag },
  { nome: "Consumer", Icone: Users },
  { nome: "Rappi", Icone: Bike },
];

type Canal = "ifood" | "99food" | "keeta";

/** Situação de uma conta, sempre com a palavra junto da cor. */
function estadoDaConta(c: IntegracaoLoja): { texto: string; situacao: Situacao } {
  if (c.status === "conectada") return { texto: "Conectado", situacao: "pronto" };
  if (c.status === "erro") return { texto: "Com erro", situacao: "erro" };
  if (c.status === "aguardando_autorizacao") return { texto: "Aguardando vínculo", situacao: "pendente" };
  return { texto: "Não conectado", situacao: "concluido" };
}

function Selo({ texto, situacao }: { texto: string; situacao: Situacao }) {
  return <span className={cn("shrink-0 whitespace-nowrap rounded-[5px] px-2 py-1 text-xs font-bold", FUNDO_SITUACAO[situacao])}>{texto}</span>;
}

function CartaoCanal({
  id,
  nome,
  nomeLoja,
  contas,
  emPreparo,
  aberto,
  onAbrir,
  hrefVinculos,
}: {
  id: "ifood" | "99food" | "keeta";
  nome: string;
  nomeLoja: string;
  contas: IntegracaoLoja[];
  /** canal que ainda não pode ser conectado nesta loja */
  emPreparo?: boolean;
  aberto: boolean;
  onAbrir: () => void;
  hrefVinculos: string;
}) {
  const ativas = contas.filter((c) => c.status !== "desconectada");
  const conectada = contas.find((c) => c.status === "conectada");
  return (
    <Panel className={cn("flex min-w-0 flex-col p-4", aberto && "border-acao ring-1 ring-acao")}>
      <h2 className="sr-only">{nome}</h2>
      <OrigemBadge origem={id} altura={24} />
      <ul className="mt-2 flex-1 divide-y divide-admin-border">
        {ativas.length === 0 && (
          <li className="flex items-center justify-between gap-2 py-3">
            <span className="min-w-0">
              <span className="block truncate text-sm font-bold">{nomeLoja}</span>
              {emPreparo && <span className="block text-xs text-admin-muted-foreground">Disponibilidade conforme integração</span>}
            </span>
            <Selo {...(emPreparo ? { texto: "Em preparação", situacao: "concluido" as const } : { texto: "Não conectado", situacao: "concluido" as const })} />
          </li>
        )}
        {ativas.map((c) => (
          <li key={c.id} className="space-y-1 py-3">
            <div className="flex items-center justify-between gap-2">
              <span className="min-w-0 truncate text-sm font-bold">{c.nome_curto?.trim() || c.merchant_nome?.trim() || "Conta sem nome"}</span>
              <Selo {...estadoDaConta(c)} />
            </div>
            {id === "ifood" && (
              <p className="flex justify-between gap-2 text-xs text-admin-muted-foreground">
                <span>Última sincronização</span>
                <span suppressHydrationWarning>{haQuanto(c.ultimo_polling_em)}</span>
              </p>
            )}
            {c.ultimo_erro && <p className="break-words text-xs text-admin-destructive">{c.ultimo_erro}</p>}
          </li>
        ))}
      </ul>
      <div className="mt-2 flex flex-wrap gap-2">
        <Button variant="outline" onClick={onAbrir} aria-expanded={aberto} aria-controls={`canal-${id}`} className="min-h-11 md:min-h-9">
          {emPreparo ? "Consultar disponibilidade" : ativas.length ? "Gerenciar conta" : "Conectar"}
        </Button>
        {conectada && (
          <Button variant="outline" asChild className="min-h-11 md:min-h-9">
            <Link href={`${hrefVinculos}?conta=${conectada.id}`}>Vínculos de produtos</Link>
          </Button>
        )}
      </div>
    </Panel>
  );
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

  const [canal, setCanal] = useState<Canal | null>(null);
  const detalhe = useRef<HTMLDivElement>(null);
  const hrefVinculos = `/l/${lojaSlug}/gestao/integracoes/vinculos`;
  const abrir = (id: Canal) => {
    setCanal(id);
    requestAnimationFrame(() => detalhe.current?.scrollIntoView({ block: "nearest" }));
  };
  const painel = (id: Canal, conteudo: ReactNode) => (
    <div id={`canal-${id}`} hidden={canal !== id}>
      {conteudo}
    </div>
  );
  const cartoes: { id: "ifood" | "99food" | "keeta"; nome: string; contas: IntegracaoLoja[]; emPreparo?: boolean }[] = [
    { id: "ifood", nome: "iFood", contas: ifood },
    { id: "99food", nome: "99Food", contas: food99?.contas ?? [], emPreparo: !food99 },
    { id: "keeta", nome: "Keeta", contas: [], emPreparo: true },
  ];

  return (
    <AppShell lojaSlug={lojaSlug} nomeLoja={nomeLoja}>
      <div className="space-y-4">
        <PageHeader title="Canais de venda" description="Conecte e gerencie as contas dos marketplaces." />

        <div className="@container">
          <div className="grid gap-4 @lg:grid-cols-2 @3xl:grid-cols-3">
            {cartoes.map((c) => (
              <CartaoCanal key={c.id} {...c} nomeLoja={nomeLoja} aberto={canal === c.id} onAbrir={() => abrir(c.id)} hrefVinculos={hrefVinculos} />
            ))}
          </div>
        </div>

        {/* os canais ficam montados: trocar não perde código de vínculo nem o que foi digitado */}
        <div ref={detalhe} hidden={!canal} className="scroll-mt-24 space-y-2">
          <div className="flex justify-end">
            <Button variant="ghost" onClick={() => setCanal(null)}>
              Fechar detalhes
            </Button>
          </div>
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
        </div>

        <div className="grid items-start gap-4 lg:grid-cols-2">
          <Panel>
            <PanelHeader title="Site próprio" />
            <div className="flex flex-wrap items-center justify-between gap-3 p-4">
              <span className="min-w-0">
                <span className="block truncate text-sm font-bold">{nomeLoja}</span>
                <span className="block text-xs text-admin-muted-foreground">Cardápio digital</span>
              </span>
              <Button variant="outline" asChild className="min-h-11 md:min-h-9">
                <Link href={`/l/${lojaSlug}/cardapio`}>Abrir cardápio</Link>
              </Button>
            </div>
          </Panel>

          <Panel>
            <PanelHeader title="Outros apps de delivery" description="Toque no app para solicitar a integração" />
            <div className="grid grid-cols-3 gap-2 p-4">
              {outrosApps.map(({ nome, Icone }) => (
                <button
                  key={nome}
                  type="button"
                  onClick={() => mostrarToast(`Solicitação de integração com ${nome} enviada!`)}
                  className="flex min-h-11 flex-col items-center gap-1 rounded-lg border border-admin-border p-3 text-center transition-colors hover:border-admin-primary hover:bg-admin-muted/50"
                >
                  <Icone className="size-5 text-acao" />
                  <span className="text-sm font-semibold text-admin-foreground">{nome}</span>
                </button>
              ))}
            </div>
          </Panel>
        </div>
      </div>
    </AppShell>
  );
}
