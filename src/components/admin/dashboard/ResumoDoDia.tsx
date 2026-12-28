"use client";

// Painel do dia (mockup 05): faixa da operação, o que pede ação, a fila de agora,
// vendas por hora e de onde vêm os pedidos. Tudo de pedidos reais.
import Link from "next/link";
import { AlertTriangle, Clock3, PackageX } from "lucide-react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Panel } from "@/components/admin/mesaviva/shared";
import { ChannelLogo } from "@/components/admin/mesaviva/origem-badge";
import { Button } from "@/components/ui/shadcn/button";
import { cn } from "@/lib/cn";
import { resumoDoDia } from "@/lib/dashboard/resumo-dia";
import { duracao, formatMoney } from "@/lib/format";
import { nomeOrigem, origemExibida } from "@/lib/integracoes/origens";
import { numeroCurto } from "@/lib/pedidos/codigo";
import { aguardandoColeta, etapaDoPedido, itensDeAtencao, prazoDoPedido, type Etapa } from "@/lib/pedidos/quadro";
import type { Disputa, PedidoAdmin } from "@/lib/types";

export interface ProdutoDoResumo {
  id: string;
  nome: string;
  imagem_url: string | null;
  disponivel_hoje: boolean;
}

// cores das fatias de "De onde vem o pedido", na ordem do maior para o menor canal
const FATIAS = ["var(--mv-destaque)", "var(--mv-sucesso)", "var(--mv-info)", "color-mix(in srgb, var(--mv-destaque) 45%, white)", "var(--mv-borda-forte)", "color-mix(in srgb, var(--mv-sucesso) 45%, white)"];

/** Um número da faixa da operação. */
function Numero({ rotulo, valor, detalhe, href, alerta }: { rotulo: string; valor: string; detalhe: React.ReactNode; href: string; alerta?: boolean }) {
  return (
    <Link href={href} className="flex min-w-0 flex-col gap-0.5 bg-admin-card p-4 text-admin-foreground no-underline hover:bg-destaque-suave focus-visible:-outline-offset-2">
      <span className="text-xs font-extrabold uppercase tracking-wider text-admin-muted-foreground">{rotulo}</span>
      <span className={cn("break-words font-(family-name:--font-marca) text-2xl font-bold tabular-nums sm:text-[1.75rem]", alerta && "text-sit-preparo")}>{valor}</span>
      <span className="text-xs text-admin-muted-foreground">{detalhe}</span>
    </Link>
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
  cabecalho,
  alertas: doServidor,
}: {
  base: string;
  pedidos: PedidoAdmin[];
  disputas: Disputa[];
  produtos: ProdutoDoResumo[];
  agora: number;
  itensEmRisco?: number;
  onVerRisco?: () => void;
  /** título da página e ações */
  cabecalho?: React.ReactNode;
  /** falhas de canal e de repasse, lidas no servidor */
  alertas?: React.ReactNode;
}) {
  const r = resumoDoDia(pedidos, agora);
  const etapas: Record<Etapa, PedidoAdmin[]> = { novos: [], preparo: [], pronto: [], entrega: [] };
  for (const p of pedidos) {
    const e = etapaDoPedido(p);
    if (e) etapas[e].push(p);
  }
  const atrasado = (p: PedidoAdmin) => {
    const prazo = prazoDoPedido(p);
    return prazo !== null && prazo < agora;
  };
  const minutosDesde = (p: PedidoAdmin) => Math.max(0, Math.floor((agora - Date.parse(p.criado_em)) / 60_000));
  const maisAntigo = (lista: PedidoAdmin[]) => (lista.length ? Math.max(...lista.map(minutosDesde)) : null);
  // novos primeiro, depois os atrasados e os mais antigos em preparo
  const porIdade = (a: PedidoAdmin, b: PedidoAdmin) => Date.parse(a.criado_em) - Date.parse(b.criado_em);
  const emPreparo = [...etapas.preparo].sort((a, b) => Number(atrasado(b)) - Number(atrasado(a)) || porIdade(a, b));
  const filaAgora = [...[...etapas.novos].sort(porIdade), ...emPreparo].slice(0, 4);
  const atencao = new Set(itensDeAtencao(pedidos, disputas, {}, agora).map((a) => a.pedidoId)).size;
  const coleta = pedidos.filter(aguardandoColeta).length;
  const emFalta = produtos.filter((p) => !p.disponivel_hoje);
  const noBalcao = etapas.pronto.filter((p) => !aguardandoColeta(p)).length;
  const variacao = r.ontem.faturamento ? Math.round(((r.hoje.faturamento - r.ontem.faturamento) / r.ontem.faturamento) * 100) : null;
  const totalPedidos = r.canais.reduce((s, c) => s + c.pedidos, 0);
  // fatias do círculo, em graus acumulados
  const fatias = r.canais.map((c, i) => {
    const antes = r.canais.slice(0, i).reduce((s, x) => s + x.pedidos, 0);
    return `${FATIAS[i % FATIAS.length]} ${(antes / totalPedidos) * 360}deg ${((antes + c.pedidos) / totalPedidos) * 360}deg`;
  });
  const fila = `${base}/pedidos`;
  const esperaNovos = maisAntigo(etapas.novos);
  const esperaPreparo = maisAntigo(etapas.preparo);
  const atrasados = etapas.preparo.filter(atrasado).length;

  const alertas = [
    atencao > 0 && { icone: AlertTriangle, texto: atencao === 1 ? "1 pedido precisa de atenção" : `${atencao} pedidos precisam de atenção`, detalhe: "Atraso, prazo perto ou cancelamento", acao: "Ver pedidos", href: `${fila}?foco=atencao`, erro: true },
    coleta > 0 && { icone: Clock3, texto: coleta === 1 ? "1 entrega pronta esperando coleta" : `${coleta} entregas prontas esperando coleta`, detalhe: noBalcao ? `Mais ${noBalcao} esperando o cliente` : "Saída ainda não registrada", acao: "Ver entregas", href: `${fila}?filtro=coleta` },
    itensEmRisco > 0 && { icone: PackageX, texto: itensEmRisco === 1 ? "1 item em risco antes do pico" : `${itensEmRisco} itens em risco antes do pico`, detalhe: "Confira o saldo", acao: "Ver itens", href: "#antes-do-pico", aoClicar: onVerRisco },
    emFalta.length > 0 && { icone: PackageX, texto: emFalta.length === 1 ? "1 produto em falta" : `${emFalta.length} produtos em falta`, detalhe: emFalta.map((p) => p.nome).join(", "), acao: "Ver cardápio", href: `${base}/cardapio/disponibilidade` },
  ].filter((a) => !!a);

  return (
    <div className="flex flex-col gap-4">
      {cabecalho}

      {/* os 1px de vão sobre o fundo claro fazem as divisórias em qualquer número de colunas */}
      <div aria-label="Operação agora" role="group" className="grid grid-cols-2 gap-px overflow-hidden rounded-3xl border border-admin-border bg-admin-border shadow-(--mv-sombra) md:grid-cols-3 xl:grid-cols-[repeat(4,1fr)_1.4fr] [&>a:last-child]:max-xl:col-span-2 md:[&>a:last-child]:max-xl:col-span-2 [&>a]:bg-admin-card">
        <Numero rotulo="Novos" valor={String(etapas.novos.length)} alerta={etapas.novos.length > 0} detalhe={esperaNovos === null ? "nada esperando" : `o mais antigo há ${duracao(esperaNovos)}`} href={fila} />
        <Numero rotulo="Em preparo" valor={String(etapas.preparo.length)} detalhe={atrasados ? `${atrasados} atrasado${atrasados > 1 ? "s" : ""}` : esperaPreparo === null ? "cozinha livre" : `o mais antigo há ${duracao(esperaPreparo)}`} alerta={atrasados > 0} href={fila} />
        <Numero rotulo="Prontos" valor={String(etapas.pronto.length)} detalhe={coleta ? `${coleta} esperando coleta` : etapas.pronto.length ? "esperando o cliente" : "nada no balcão"} href={fila} />
        <Numero rotulo="Em entrega" valor={String(etapas.entrega.length)} detalhe={etapas.entrega.length ? "na rua" : "nenhuma na rua"} href={`${fila}?filtro=expedicao`} />
        <Numero
          rotulo="Vendas de hoje"
          valor={formatMoney(r.hoje.faturamento)}
          detalhe={
            r.hoje.pedidos === 0 ? (
              "nenhum pedido ainda"
            ) : (
              <>
                {r.hoje.pedidos} pedido{r.hoje.pedidos > 1 ? "s" : ""} · ticket {formatMoney(r.hoje.ticket ?? 0)}
                {variacao !== null && ` · ${variacao > 0 ? "+" : ""}${variacao}% vs. ontem`}
              </>
            )
          }
          href={`${base}/relatorios`}
        />
      </div>

      {doServidor}
      {alertas.length > 0 && (
        <ul aria-label="Pendências" className="grid gap-2 lg:grid-cols-2 lg:[&>li:last-child:nth-child(odd)]:col-span-2">
          {alertas.map((a) => (
            <li key={a.href}>
              <Link
                href={a.href}
                onClick={"aoClicar" in a ? a.aoClicar : undefined}
                className={cn("flex min-h-14 items-center gap-3 rounded-2xl border px-4 py-2.5 text-sm no-underline", a.erro ? "border-sit-erro/30 bg-sit-erro-suave" : "border-destaque/40 bg-destaque-suave")}
              >
                <a.icone className={cn("size-5 shrink-0", a.erro ? "text-sit-erro" : "text-navy")} aria-hidden />
                <span className="min-w-0 flex-1">
                  <span className="block font-bold text-titulo">{a.texto}</span>
                  <span className="block truncate text-xs text-admin-muted-foreground">{a.detalhe}</span>
                </span>
                <span className="shrink-0 rounded-full border border-admin-border bg-admin-card px-3 py-1.5 text-xs font-bold text-titulo">{a.acao}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}

      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1.7fr)_minmax(18rem,1fr)]">
        <div className="flex min-w-0 flex-col gap-4">
          <Panel className="min-w-0 rounded-3xl p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-xl font-bold text-titulo">Fila agora</h2>
              <Button asChild variant="outline" className="rounded-full">
                <Link href={fila}>Abrir fila</Link>
              </Button>
            </div>
            {filaAgora.length === 0 ? (
              <p className="mt-3 rounded-2xl border border-dashed border-admin-border px-4 py-6 text-center text-sm text-admin-muted-foreground">
                Fila livre. Avisamos com som quando chegar pedido.
              </p>
            ) : (
              <ul className="mt-3 grid gap-3 md:grid-cols-2">
                {filaAgora.map((p) => {
                  const tarde = atrasado(p);
                  const novo = etapaDoPedido(p) === "novos";
                  return (
                    <li key={p.id} className={cn("flex min-w-0 flex-col gap-2 rounded-2xl border p-3.5", tarde ? "border-sit-erro bg-sit-erro-suave/50" : "border-admin-border")}>
                      <div className="flex items-center justify-between gap-2">
                        <b className="text-titulo">#{numeroCurto(p)}</b>
                        <span className="flex items-center gap-1.5 text-xs font-bold">
                          <ChannelLogo origem={origemExibida(p)} altura={20} /> {nomeOrigem(origemExibida(p))}
                        </span>
                      </div>
                      <p className="break-words text-xs text-admin-muted-foreground">
                        {[p.cliente_nome, novo ? "esperando aceite" : "em preparo"].filter(Boolean).join(" · ")}
                      </p>
                      <ul className="grow border-y border-dashed border-admin-border py-2 text-sm">
                        {p.itens.slice(0, 3).map((i, n) => (
                          <li key={n} className="break-words">
                            {i.quantidade}× {i.nome_produto_no_momento}
                          </li>
                        ))}
                        {p.itens.length > 3 && <li className="text-admin-muted-foreground">e mais {p.itens.length - 3}</li>}
                      </ul>
                      <div className="flex items-center justify-between gap-2 text-sm font-bold tabular-nums">
                        <span className={cn(tarde && "text-sit-erro")}>
                          {tarde ? `Atrasado ${duracao(Math.floor((agora - prazoDoPedido(p)!) / 60_000))}` : `há ${duracao(minutosDesde(p))}`}
                        </span>
                        <span>{formatMoney(p.valor_total)}</span>
                      </div>
                      <Button asChild variant="outline" className="h-11 rounded-full">
                        <Link href={`${fila}?pedido=${p.id}`}>{novo ? "Abrir para aceitar" : "Abrir pedido"}</Link>
                      </Button>
                    </li>
                  );
                })}
              </ul>
            )}
          </Panel>

          <Panel className="min-w-0 rounded-3xl p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-xl font-bold text-titulo">Vendas por hora</h2>
              <p className="flex items-center gap-3 text-xs font-bold text-admin-muted-foreground">
                <span className="inline-flex items-center gap-1.5">
                  <span className="size-2.5 rounded-sm bg-destaque" aria-hidden /> Hoje
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="size-2.5 rounded-sm bg-borda-forte" aria-hidden /> Ontem
                </span>
              </p>
            </div>
            <div className="mt-3 h-52 max-w-[920px]">
              <ResponsiveContainer width="100%" height="100%" debounce={120}>
                <BarChart data={r.porHora} margin={{ top: 8, right: 0, left: 0, bottom: 0 }} barGap={2}>
                  <CartesianGrid vertical={false} stroke="var(--mv-borda)" />
                  <XAxis dataKey="hora" tickLine={false} axisLine={false} fontSize={12} />
                  <YAxis tickLine={false} axisLine={false} fontSize={12} width={64} tickFormatter={(v) => `R$ ${Number(v).toLocaleString("pt-BR")}`} />
                  <Tooltip cursor={{ fill: "var(--mv-acao-suave)" }} formatter={(v, n) => [formatMoney(Number(v)), n === "hoje" ? "Hoje" : "Ontem"]} itemStyle={{ color: "var(--mv-titulo)" }} contentStyle={{ borderRadius: 12, border: "1px solid var(--mv-borda)", boxShadow: "none" }} />
                  <Bar dataKey="ontem" fill="var(--mv-borda-forte)" radius={[6, 6, 0, 0]} isAnimationActive={false} />
                  <Bar dataKey="hoje" fill="var(--mv-destaque)" radius={[6, 6, 0, 0]} isAnimationActive={false} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Panel>
        </div>

        <Panel className="min-w-0 rounded-3xl p-4 sm:p-5">
          <h2 className="text-xl font-bold text-titulo">De onde vem o pedido</h2>
          {totalPedidos === 0 ? (
            <p className="mt-3 text-sm text-admin-muted-foreground">Nenhum pedido hoje ainda.</p>
          ) : (
            <>
              <div className="mx-auto mt-4 grid size-36 place-items-center rounded-full" style={{ background: `conic-gradient(${fatias.join(", ")})` }} aria-hidden>
                <span className="grid size-24 place-items-center rounded-full bg-admin-card text-center leading-tight">
                  <span>
                    <b className="block text-2xl tabular-nums">{totalPedidos}</b>
                    <span className="text-xs text-admin-muted-foreground">{totalPedidos === 1 ? "pedido" : "pedidos"}</span>
                  </span>
                </span>
              </div>
              <ul className="mt-4 space-y-2.5">
                {r.canais.map((c, i) => (
                  <li key={c.origem} className="flex items-center gap-2 text-sm font-bold">
                    <span className="size-2.5 shrink-0 rounded-sm" style={{ background: FATIAS[i % FATIAS.length] }} aria-hidden />
                    <ChannelLogo origem={c.origem} altura={20} />
                    <span className="min-w-0 flex-1 truncate">{nomeOrigem(c.origem)}</span>
                    <span className="tabular-nums text-admin-muted-foreground">{c.pedidos}</span>
                    <span className="min-w-20 text-right tabular-nums">{formatMoney(c.total)}</span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </Panel>
      </div>
    </div>
  );
}
