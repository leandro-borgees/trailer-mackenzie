"use client";

// Integrações com apps de delivery. O iFood é real (conexão por código de
// vínculo, ver src/lib/ifood). Canal que ainda não funciona nesta loja fica escondido.
import { Painel99Food } from "./Painel99Food";
import { useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { AppShell } from "@/components/admin/mesaviva/app-shell";
import { ChannelLogo, OrigemBadge } from "@/components/admin/mesaviva/origem-badge";
import { FUNDO_SITUACAO, PageHeader, Panel, PanelHeader, type Situacao } from "@/components/admin/mesaviva/shared";
import { Button } from "@/components/ui/shadcn/button";
import { cn } from "@/lib/cn";
import type { IntegracaoLoja } from "@/lib/data/integracoes";
import { haQuanto, PainelIfood } from "./PainelIfood";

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

function LinhaCanal({
  id,
  nome,
  contas,
  emPreparo,
  aberto,
  onAbrir,
}: {
  id: "ifood" | "99food" | "keeta";
  nome: string;
  contas: IntegracaoLoja[];
  /** canal que ainda não pode ser conectado nesta loja */
  emPreparo?: boolean;
  aberto: boolean;
  onAbrir: () => void;
}) {
  const ativas = contas.filter((c) => c.status !== "desconectada");
  return (
    <li className="flex flex-wrap items-center gap-3 py-4">
      <h3 className="sr-only">{nome}</h3>
      <span className="w-28 shrink-0">
        <OrigemBadge origem={id} altura={24} />
      </span>
      <ul className="min-w-44 flex-1 space-y-2">
        {ativas.length === 0 && (
          <li className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-sm text-admin-muted-foreground">{emPreparo ? "Disponibilidade conforme integração" : "Nenhuma conta ligada"}</span>
            <Selo {...(emPreparo ? { texto: "Em preparação", situacao: "concluido" as const } : { texto: "Não conectado", situacao: "concluido" as const })} />
          </li>
        )}
        {ativas.map((c) => (
          <li key={c.id} className="space-y-0.5">
            <span className="flex flex-wrap items-center justify-between gap-2">
              <span className="min-w-0 truncate text-sm font-bold">{c.nome_curto?.trim() || c.merchant_nome?.trim() || "Conta sem nome"}</span>
              <Selo {...estadoDaConta(c)} />
            </span>
            {id === "ifood" && (
              <span className="block text-xs text-admin-muted-foreground" suppressHydrationWarning>
                Última sincronização {haQuanto(c.ultimo_polling_em)}
              </span>
            )}
            {c.ultimo_erro && <span className="block break-words text-xs text-admin-destructive">{c.ultimo_erro}</span>}
          </li>
        ))}
      </ul>
      <Button variant={ativas.length || emPreparo ? "outline" : "aceitar"} onClick={onAbrir} aria-expanded={aberto} aria-controls={`canal-${id}`} className="min-h-11 md:min-h-9">
        {emPreparo ? "Consultar disponibilidade" : ativas.length ? "Gerenciar conta" : "Conectar"}
      </Button>
    </li>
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
  extra,
}: {
  extra?: React.ReactNode;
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

  const [canal, setCanal] = useState<Canal | null>(null);
  const [copiado, setCopiado] = useState(false);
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
  const visiveis = cartoes.filter((c) => !c.emPreparo);

  return (
    <AppShell lojaSlug={lojaSlug} nomeLoja={nomeLoja}>
      <div className="space-y-4">
        <PageHeader title="Canais de venda" />

        <Panel className="p-4 sm:p-5">
          <h2 className="text-lg font-bold text-titulo">Seus canais</h2>
          <ul className="divide-y divide-admin-border">
            {/* o site da própria loja é um canal como os outros */}
            <li className="flex flex-wrap items-center gap-3 py-4">
              <h3 className="sr-only">Site próprio</h3>
              <span className="w-28 shrink-0">
                <OrigemBadge origem="proprio" altura={24} />
              </span>
              <span className="min-w-44 flex-1">
                <span className="block truncate text-sm font-bold">{nomeLoja}</span>
                <span className="block text-xs text-admin-muted-foreground">Cardápio digital</span>
              </span>
              <Button variant="outline" asChild className="min-h-11 md:min-h-9">
                <Link href={`/l/${lojaSlug}/cardapio`}>Abrir cardápio</Link>
              </Button>
            </li>
            {visiveis.map((c) => (
              <LinhaCanal key={c.id} {...c} aberto={canal === c.id} onAbrir={() => abrir(c.id)} />
            ))}
          </ul>
        </Panel>

        <div className="grid items-start gap-4 md:grid-cols-2">
          <Panel className="space-y-2 p-4 sm:p-5">
            <h2 className="text-lg font-bold text-titulo">Link da loja</h2>
            <p className="break-all text-sm font-bold">teifood.com.br/l/{lojaSlug}/cardapio</p>
            <Button
              variant="outline"
              className="min-h-11 md:min-h-9"
              onClick={async () => {
                await navigator.clipboard.writeText(`${window.location.origin}/l/${lojaSlug}/cardapio`);
                setCopiado(true);
              }}
            >
              {copiado ? "Link copiado" : "Copiar link"}
            </Button>
          </Panel>
          {visiveis.some((c) => c.contas.some((x) => x.status === "conectada")) && (
            <Panel className="space-y-2 p-4 sm:p-5">
              <h2 className="text-lg font-bold text-titulo">Vínculos de produtos</h2>
              <p className="text-sm text-admin-muted-foreground">Liga os itens dos canais ao seu estoque.</p>
              <Button variant="outline" asChild className="min-h-11 md:min-h-9">
                <Link href={`${hrefVinculos}?conta=${visiveis.flatMap((c) => c.contas).find((x) => x.status === "conectada")!.id}`}>Gerenciar vínculos</Link>
              </Button>
            </Panel>
          )}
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
            icone={<ChannelLogo origem="99food" />}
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
            icone={<ChannelLogo origem="keeta" />}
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
        {extra}
      </div>
    </AppShell>
  );
}
