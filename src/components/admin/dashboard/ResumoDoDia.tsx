"use client";

// Topo da Visão geral: situação agora, 4 indicadores, vendas por horário e por canal,
// pedidos em andamento, mais vendidos e o que precisa de atenção. Tudo de pedidos reais.
import Link from "next/link";
import { AlertTriangle, ArrowDown, ArrowRight, ArrowUp, ChevronRight, ClipboardList, Clock3, PackageX, Receipt, ShoppingBag, Utensils, Wallet, type LucideIcon } from "lucide-react";
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Panel } from "@/components/admin/mesaviva/shared";
import { ChannelLogo } from "@/components/admin/mesaviva/origem-badge";
import { useGestao } from "@/components/admin/mesaviva/gestao-context";
import { Button } from "@/components/ui/shadcn/button";
import { cn } from "@/lib/cn";
import { resumoDoDia } from "@/lib/dashboard/resumo-dia";
import { formatMoney } from "@/lib/format";
import { nomeOrigem } from "@/lib/integracoes/origens";
import { aguardandoColeta, etapaDoPedido, itensDeAtencao, type Etapa } from "@/lib/pedidos/quadro";
import type { Disputa, PedidoAdmin } from "@/lib/types";

export interface ProdutoDoResumo {
  id: string;
  nome: string;
  imagem_url: string | null;
  disponivel_hoje: boolean;
}

/** Variação contra ontem; `menorEMelhor` pro tempo de preparo. Sem base, diz que não há. */
function Variacao({ atual, antes, menorEMelhor }: { atual: number | null; antes: number | null; menorEMelhor?: boolean }) {
  if (atual === null || !antes) return <span className="text-xs text-admin-muted-foreground">sem comparação com ontem</span>;
  const pct = Math.round(((atual - antes) / antes) * 100);
  const bom = pct === 0 ? null : menorEMelhor ? pct < 0 : pct > 0;
  const Seta = pct < 0 ? ArrowDown : ArrowUp;
  return (
    <span className="flex flex-wrap items-center gap-1 text-xs">
      <span className={cn("inline-flex items-center gap-0.5 font-extrabold", bom === null ? "text-admin-muted-foreground" : bom ? "text-sit-pronto" : "text-sit-erro")}>
        {pct !== 0 && <Seta className="size-3.5" aria-hidden />}
        {Math.abs(pct)}%
      </span>
      <span className="text-admin-muted-foreground">vs. ontem, mesma hora</span>
    </span>
  );
}

function Kpi({ rotulo, valor, icone: Icone, href, children }: { rotulo: string; valor: string; icone: LucideIcon; href: string; children: React.ReactNode }) {
  return (
    <Link href={href} className="flex min-w-0 flex-col gap-2 rounded-mv border border-admin-border bg-admin-card p-4 shadow-(--mv-sombra) hover:border-borda-forte">
      <span className="flex items-center gap-2">
        <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-acao-suave text-navy">
          <Icone className="size-4" aria-hidden />
        </span>
        <span className="text-xs font-bold text-admin-muted-foreground sm:text-sm">{rotulo}</span>
      </span>
      <span className="break-words text-2xl font-extrabold leading-none tabular-nums text-titulo sm:text-[1.75rem]">{valor}</span>
      {children}
    </Link>
  );
}

function Titulo({ texto, href, link }: { texto: string; href?: string; link?: string }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="text-base font-extrabold text-titulo">{texto}</h2>
      {href && (
        <Link href={href} className="inline-flex min-h-9 items-center gap-1 text-xs font-bold text-navy underline-offset-2 hover:underline">
          {link} <ChevronRight className="size-3.5" aria-hidden />
        </Link>
      )}
    </div>
  );
}

export function ResumoDoDia({
  base,
  pedidos,
  disputas,
  produtos,
  agora,
  itensEmRisco = 0,
  onVerRisco,
}: {
  base: string;
  pedidos: PedidoAdmin[];
  disputas: Disputa[];
  produtos: ProdutoDoResumo[];
  agora: number;
  itensEmRisco?: number;
  onVerRisco?: () => void;
}) {
  const gestao = useGestao();
  const r = resumoDoDia(pedidos, agora);
  const etapas: Record<Etapa, number> = { novos: 0, preparo: 0, pronto: 0, entrega: 0 };
  for (const p of pedidos) {
    const e = etapaDoPedido(p);
    if (e) etapas[e]++;
  }
  const atencao = new Set(itensDeAtencao(pedidos, disputas, {}, agora).map((a) => a.pedidoId)).size;
  const coleta = pedidos.filter(aguardandoColeta).length;
  const emFalta = produtos.filter((p) => !p.disponivel_hoje);
  const noBalcao = pedidos.filter((p) => etapaDoPedido(p) === "pronto" && !aguardandoColeta(p)).length;
  const emAndamento = pedidos.filter((p) => etapaDoPedido(p) === "novos" || etapaDoPedido(p) === "preparo");
  const esperaMin = emAndamento.length ? Math.floor((agora - Math.min(...emAndamento.map((p) => Date.parse(p.criado_em)))) / 60_000) : null;
  const totalCanais = r.canais.reduce((s, c) => s + c.total, 0);
  const foto = new Map(produtos.map((p) => [p.id, p.imagem_url]));
  const fila = `${base}/pedidos`;

  const alertas = [
    atencao > 0 && { icone: AlertTriangle, texto: `${atencao} ${atencao === 1 ? "pedido precisa" : "pedidos precisam"} de atenção`, href: `${fila}?foco=atencao`, erro: true },
    coleta > 0 && { icone: Clock3, texto: `${coleta} ${coleta === 1 ? "entrega pronta esperando" : "entregas prontas esperando"} coleta${noBalcao ? ` · +${noBalcao} esperando o cliente` : ""}`, href: `${fila}?filtro=coleta` },
    itensEmRisco > 0 && { icone: PackageX, texto: `${itensEmRisco} ${itensEmRisco === 1 ? "item em risco" : "itens em risco"} antes do pico`, href: "#antes-do-pico", aoClicar: onVerRisco },
    emFalta.length > 0 && { icone: PackageX, texto: `${emFalta.length} ${emFalta.length === 1 ? "produto em falta" : "produtos em falta"}: ${emFalta.map((p) => p.nome).join(", ")}`, href: `${base}/cardapio/disponibilidade` },
  ].filter((a) => !!a);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-mv border border-admin-border bg-admin-card px-4 py-3 shadow-(--mv-sombra)">
        <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm font-bold">
          {gestao && (
            <span className="inline-flex items-center gap-2">
              <span className={cn("size-2.5 rounded-full", gestao.aberto && !gestao.foraDoHorario ? "bg-sit-pronto" : "bg-sit-erro")} aria-hidden />
              {gestao.foraDoHorario ? "Fora do horário" : gestao.aberto ? "Operação ativa" : "Loja fechada"}
            </span>
          )}
          <span className={cn("inline-flex items-center gap-2", gestao && "border-l border-admin-border pl-4")}>
            <span className={cn("min-w-6 rounded-md px-1.5 text-center text-xs leading-6 tabular-nums", etapas.novos ? "bg-destaque-solido text-white" : "bg-coluna")}>{etapas.novos}</span>
            {etapas.novos === 1 ? "pedido novo" : "pedidos novos"}
          </span>
        </p>
        <Button asChild className="h-11">
          <Link href={fila}>
            <ClipboardList /> Ver pedidos
          </Link>
        </Button>
      </div>

      <div className="grid grid-cols-2 gap-2 sm:gap-4 xl:grid-cols-4">
        <Kpi rotulo="Faturamento" valor={formatMoney(r.hoje.faturamento)} icone={Wallet} href={`${base}/relatorios`}>
          <Variacao atual={r.hoje.faturamento} antes={r.ontem.faturamento} />
        </Kpi>
        <Kpi rotulo="Pedidos" valor={String(r.hoje.pedidos)} icone={ShoppingBag} href={`${base}/pedidos/historico`}>
          <Variacao atual={r.hoje.pedidos} antes={r.ontem.pedidos} />
        </Kpi>
        <Kpi rotulo="Ticket médio" valor={r.hoje.ticket === null ? "–" : formatMoney(r.hoje.ticket)} icone={Receipt} href={`${base}/relatorios`}>
          <Variacao atual={r.hoje.ticket} antes={r.ontem.ticket} />
        </Kpi>
        <Kpi rotulo="Preparo (mediana)" valor={r.hoje.preparo === null ? "–" : `${r.hoje.preparo} min`} icone={Clock3} href={`${base}/relatorios/operacao`}>
          <Variacao atual={r.hoje.preparo} antes={r.ontem.preparo} menorEMelhor />
        </Kpi>
      </div>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1.8fr)_minmax(0,1fr)]">
        <Panel className="min-w-0 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Titulo texto="Vendas por horário" />
            <p className="flex items-center gap-3 text-xs font-bold text-admin-muted-foreground">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-0.5 w-4 bg-navy" aria-hidden /> Hoje
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-0.5 w-4 bg-destaque" aria-hidden /> Ontem
              </span>
            </p>
          </div>
          <div className="mt-2 h-60">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={r.porHora} margin={{ top: 8, right: 8, left: -8, bottom: 0 }}>
                <CartesianGrid vertical={false} stroke="var(--mv-borda)" />
                <XAxis dataKey="hora" tickLine={false} axisLine={false} fontSize={11} />
                <YAxis tickLine={false} axisLine={false} fontSize={11} />
                <Tooltip formatter={(v, n) => [formatMoney(Number(v)), n === "hoje" ? "Hoje" : "Ontem"]} contentStyle={{ borderRadius: 10, border: "1px solid var(--mv-borda)", boxShadow: "none" }} />
                <Area type="monotone" dataKey="ontem" stroke="var(--mv-destaque)" strokeWidth={2} fill="none" isAnimationActive={false} />
                <Area type="monotone" dataKey="hoje" stroke="var(--mv-navy)" strokeWidth={2.5} fill="var(--mv-navy)" fillOpacity={0.08} isAnimationActive={false} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </Panel>

        <Panel className="min-w-0 p-4">
          <Titulo texto="Vendas por canal" href={`${base}/relatorios`} link="Relatórios" />
          {r.canais.length === 0 ? (
            <p className="mt-6 text-sm text-admin-muted-foreground">Nenhuma venda hoje ainda.</p>
          ) : (
            <ul className="mt-3 space-y-3">
              {r.canais.map((c) => {
                const pct = totalCanais ? Math.round((c.total / totalCanais) * 100) : 0;
                return (
                  <li key={c.origem}>
                    <div className="flex items-center gap-2 text-sm font-bold">
                      <ChannelLogo origem={c.origem} altura={20} />
                      <span className="min-w-0 flex-1 truncate">{nomeOrigem(c.origem)}</span>
                      <span className="tabular-nums">{formatMoney(c.total)}</span>
                      <span className="w-10 text-right tabular-nums text-admin-muted-foreground">{pct}%</span>
                    </div>
                    <div className="mt-1 h-2 overflow-hidden rounded-full bg-acao-suave">
                      <div className="h-full rounded-full bg-navy" style={{ width: `${pct}%` }} />
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </Panel>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Panel className="min-w-0 p-4">
          <Titulo texto="Pedidos em andamento" href={fila} link="Abrir fila" />
          <ul className="mt-2 divide-y divide-admin-border">
            {(
              [
                ["Novos", etapas.novos],
                ["Em preparo", etapas.preparo],
                ["Prontos", etapas.pronto],
                ["Em entrega", etapas.entrega],
              ] as const
            ).map(([rotulo, n]) => (
              <li key={rotulo} className="flex min-h-11 items-center justify-between text-sm font-bold">
                {rotulo}
                <span className={cn("min-w-8 rounded-md px-2 text-center leading-7 tabular-nums", n && rotulo === "Novos" ? "bg-destaque-solido text-white" : n ? "bg-navy text-white" : "bg-coluna")}>{n}</span>
              </li>
            ))}
          </ul>
          {esperaMin !== null && (
            <p className="mt-2 text-xs text-admin-muted-foreground">O mais antigo ainda não pronto foi feito há {esperaMin < 60 ? `${esperaMin} min` : esperaMin < 1440 ? `${Math.floor(esperaMin / 60)} h ${esperaMin % 60} min` : `${Math.floor(esperaMin / 1440)} dia(s)`}.</p>
          )}
        </Panel>

        <Panel className="min-w-0 p-4">
          <Titulo texto="Produtos mais vendidos" href={`${base}/relatorios/produtos`} link="Ver todos" />
          {r.produtos.length === 0 ? (
            <p className="mt-6 text-sm text-admin-muted-foreground">Nenhuma venda hoje ainda.</p>
          ) : (
            <ul className="mt-2 divide-y divide-admin-border">
              {r.produtos.map((p) => {
                const url = p.produtoId ? foto.get(p.produtoId) : null;
                return (
                  <li key={p.nome} className="flex min-h-12 items-center gap-3 py-1.5 text-sm">
                    {url ? (
                      // eslint-disable-next-line @next/next/no-img-element -- foto do produto (endereço externo variável)
                      <img src={url} alt="" className="size-9 shrink-0 rounded-lg object-cover" />
                    ) : (
                      <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-creme text-navy">
                        <Utensils className="size-4" aria-hidden />
                      </span>
                    )}
                    <span className="min-w-0 flex-1 truncate font-bold">{p.nome}</span>
                    <span className="whitespace-nowrap tabular-nums text-admin-muted-foreground">{p.quantidade} un.</span>
                  </li>
                );
              })}
            </ul>
          )}
        </Panel>

        <Panel className="min-w-0 p-4">
          <Titulo texto="Atenção necessária" />
          <p className="text-xs text-admin-muted-foreground">
            Cardápio hoje: {produtos.length - emFalta.length} de {produtos.length} disponíveis
          </p>
          {alertas.length === 0 ? (
            <p className="mt-6 text-sm text-admin-muted-foreground">Nada pedindo atenção agora.</p>
          ) : (
            <ul className="mt-2 space-y-2">
              {alertas.map((a) => (
                <li key={a.href}>
                  <Link href={a.href} onClick={"aoClicar" in a ? a.aoClicar : undefined} className={cn("flex min-h-12 items-center gap-3 rounded-lg px-3 py-2 text-sm font-bold", a.erro ? "bg-sit-erro-suave text-sit-erro" : "bg-sit-pendente-suave text-sit-pendente")}>
                    <a.icone className="size-4 shrink-0" aria-hidden />
                    <span className="line-clamp-2 min-w-0 flex-1">{a.texto}</span>
                    <ArrowRight className="size-4 shrink-0" aria-hidden />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
    </div>
  );
}
