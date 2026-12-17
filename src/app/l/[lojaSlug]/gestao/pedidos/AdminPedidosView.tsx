"use client";

// "Pedidos Novos": quadro Kanban com 4 colunas — Preparo, Pronto, Entrega e Finalizado
// (só os de hoje). Dado real via AdminPedidosSupabase (realtime) ou mock via AdminPedidosMock.
// O pedido pago já entra "em_preparo" (sem etapa de aceite). "finalizado" no banco = pronto;
// "retirado" = retirado/entregue. Entrega própria "saiu" = finalizado + entrega_status
// "a_caminho". aguardando_pagamento não aparece: vw_pedidos_admin já filtra pedidos pagos.
// Cancelados e o histórico antigo ficam em "Pedidos Históricos". Clicar no card abre o
// detalhe (cancelar, imprimir, disputa do iFood); o botão do card avança pro próximo passo.
import { codigoPedido } from "@/lib/pedidos/codigo";
import { useEffect, useMemo, useRef, useState } from "react";
import { useParams } from "next/navigation";
import { AlertTriangle, Bike, Check, ChefHat, Clock, Maximize2, Minimize2, PackageCheck, Printer, Store, X, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/shadcn/button";
import { Switch } from "@/components/ui/shadcn/switch";
import { imprimirComanda } from "@/lib/impressao/comanda";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/shadcn/dialog";
import { AppShell } from "@/components/admin/mesaviva/app-shell";
import { OrigemBadge } from "@/components/admin/mesaviva/origem-badge";
import { EmptyState, PageHeader, SearchBox } from "@/components/admin/mesaviva/shared";
import { formatHora, formatMoney } from "@/lib/format";
import { cn } from "@/lib/cn";
import { nomeOrigem } from "@/lib/integracoes/origens";
import type { Disputa, PedidoAdmin, StatusPedido } from "@/lib/types";
import { RastreioBotoes } from "./RastreioBotoes";
import { DetalhePedidoCorpo, formatarDecorrido, resumoItens } from "./pedido-comum";
import { ehEntregaPropria, rotuloStatusPedido, temEtapaDeEntrega } from "@/lib/entrega/pedido";
import { buscarMotivosCancelamentoIfood, type MotivoCancelamentoIfood } from "@/lib/data/pedidos-actions";

type Coluna = "preparo" | "pronto" | "entrega" | "finalizado";

const emPreparoStatus: StatusPedido[] = ["em_preparo", "recebido"];
// Só dá pra cancelar enquanto o pedido ainda não ficou pronto.
const podeCancelar = (status: StatusPedido) => emPreparoStatus.includes(status);

// America/Sao_Paulo: "YYYY-MM-DD" do dia, pra mostrar em "Finalizado" só o que foi de hoje.
const diaSP = (iso: string | number) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date(iso));

const MAX_FINALIZADOS = 30;

/** Em qual coluna o pedido está (null = fora do quadro: cancelado ou ainda sem pagar). */
function colunaDoPedido(p: PedidoAdmin): Coluna | null {
  if (emPreparoStatus.includes(p.status)) return "preparo";
  if (p.status === "finalizado") return temEtapaDeEntrega(p) && p.entrega_status === "a_caminho" ? "entrega" : "pronto";
  if (p.status === "retirado") return "finalizado";
  return null;
}

const COLUNAS: { id: Coluna; titulo: string; dica: string; icon: LucideIcon; vazio: string }[] = [
  { id: "preparo", titulo: "Em preparo", dica: "na chapa agora", icon: ChefHat, vazio: "Fila livre. Avisamos com som quando chegar pedido." },
  { id: "pronto", titulo: "Prontos", dica: "aguardando retirada ou entregador", icon: PackageCheck, vazio: "Nada esperando no balcão." },
  { id: "entrega", titulo: "Em entrega", dica: "saiu para o cliente", icon: Bike, vazio: "Nenhuma entrega na rua." },
  { id: "finalizado", titulo: "Concluídos hoje", dica: "retirados ou entregues", icon: Check, vazio: "Os pedidos concluídos hoje aparecem aqui." },
];

const minutos = (ms: number) => Math.max(0, Math.round(ms / 60_000));

/** Cronômetro de preparo: tempo decorrido contra a previsão de "pronto" do pedido. */
function estadoSla(p: PedidoAdmin, agora: number) {
  if (!p.pronto_estimado_em) return null;
  const inicio = new Date(p.criado_em).getTime();
  const fim = new Date(p.pronto_estimado_em).getTime();
  const total = Math.max(fim - inicio, 60_000);
  const decorrido = agora - inicio;
  const razao = decorrido / total;
  if (agora > fim) return { tom: "atrasado" as const, texto: `Atrasado ${Math.max(minutos(agora - fim), 1)} min`, razao: 1 };
  return { tom: razao > 0.7 ? ("atencao" as const) : ("ok" as const), texto: `${Math.max(minutos(fim - agora), 1)} min restantes`, razao };
}

function BarraSla({ p, agora, grande }: { p: PedidoAdmin; agora: number; grande?: boolean }) {
  const sla = estadoSla(p, agora);
  if (!sla) return null;
  return (
    <div>
      <div
        className={cn(
          "flex items-center gap-1 font-extrabold",
          grande ? "text-base" : "text-xs",
          sla.tom === "atrasado" ? "text-admin-destructive" : sla.tom === "atencao" ? "text-admin-warning-foreground" : "text-admin-success",
        )}
      >
        {sla.tom === "atrasado" ? <AlertTriangle className="size-3.5" /> : <Clock className="size-3.5" />}
        {sla.texto}
      </div>
      <div
        className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-admin-muted"
        role="progressbar"
        aria-label="Tempo de preparo"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(Math.min(sla.razao, 1) * 100)}
      >
        <div
          className={cn(
            "h-full rounded-full transition-[width] duration-500",
            sla.tom === "atrasado" ? "bg-admin-destructive" : sla.tom === "atencao" ? "bg-admin-warning" : "bg-admin-success",
          )}
          style={{ width: `${Math.round(Math.min(sla.razao, 1) * 100)}%` }}
        />
      </div>
    </div>
  );
}

const MAX_IMPRESSOS_GUARDADOS = 200;

function lerLista(chave: string): string[] {
  try {
    const bruto = localStorage.getItem(chave);
    return bruto ? (JSON.parse(bruto) as string[]) : [];
  } catch {
    return [];
  }
}

/** Imprime sozinho cada pedido novo que entra em preparo, neste aparelho.
 * Desligado por padrão; a escolha e os pedidos já impressos ficam no
 * localStorage (por loja) pra não repetir a comanda ao recarregar a tela. */
function useAutoImpressao(
  lojaSlug: string,
  nomeLoja: string,
  pedidos: PedidoAdmin[],
) {
  const chaveAuto = `trailler:autoimprimir:${lojaSlug}`;
  const chaveImpressos = `trailler:impressos:${lojaSlug}`;
  const [ativo, setAtivo] = useState(false);
  const primeiraCarga = useRef(true);

  useEffect(() => {
    try {
      // lê a preferência do aparelho só depois de montar (no servidor não há
      // localStorage; ler no useState causaria erro de hidratação).
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setAtivo(localStorage.getItem(chaveAuto) === "1");
    } catch {
      // localStorage indisponível: segue desligado.
    }
  }, [chaveAuto]);

  useEffect(() => {
    const emPreparo = pedidos.filter(
      (p) => p.status === "em_preparo" || p.status === "recebido",
    );
    const impressos = new Set(lerLista(chaveImpressos));

    // na primeira carga só marca o que já existe como "visto" — não reimprime
    // a fila inteira toda vez que abrem a tela.
    if (primeiraCarga.current) {
      primeiraCarga.current = false;
      emPreparo.forEach((p) => impressos.add(p.id));
    } else if (ativo) {
      emPreparo
        .filter((p) => !impressos.has(p.id))
        .forEach((p) => {
          impressos.add(p.id);
          imprimirComanda(p, nomeLoja);
        });
    } else {
      emPreparo.forEach((p) => impressos.add(p.id));
    }

    try {
      localStorage.setItem(
        chaveImpressos,
        JSON.stringify([...impressos].slice(-MAX_IMPRESSOS_GUARDADOS)),
      );
    } catch {
      // sem persistência: no pior caso reimprime após recarregar.
    }
  }, [pedidos, ativo, nomeLoja, chaveImpressos]);

  function alternar(valor: boolean) {
    setAtivo(valor);
    try {
      localStorage.setItem(chaveAuto, valor ? "1" : "0");
    } catch {
      // ignora
    }
  }

  return { ativo, alternar };
}

/** O que o iFood faz se a loja não responder (código cru do iFood -> português). */
function rotuloTimeout(acao: string): string {
  const mapa: Record<string, string> = {
    ACCEPT_CASE: "aceita o cancelamento",
    REJECT_CASE: "recusa o cancelamento",
  };
  return mapa[acao.toUpperCase()] ?? acao;
}

/** Tempo que falta pra disputa expirar, em mm:ss ("expirou" se já passou). */
function formatarRestante(expiraEm: string | null, agora: number): string {
  if (!expiraEm) return "sem prazo informado";
  const seg = Math.floor((new Date(expiraEm).getTime() - agora) / 1000);
  if (seg <= 0) return "expirou";
  return `${String(Math.floor(seg / 60)).padStart(2, "0")}:${String(seg % 60).padStart(2, "0")}`;
}

/** Entrega do pedido (própria ou de plataforma) — decide o texto dos botões e o ícone do card. */
const ehEntrega = (p: PedidoAdmin) => ehEntregaPropria(p) || p.origem_dados?.tipo === "entrega";

export function AdminPedidosView({
  nomeLoja,
  pedidos,
  onAvancar,
  onEntrega,
  disputas = [],
  onResponderDisputa,
}: {
  nomeLoja: string;
  pedidos: PedidoAdmin[];
  onAvancar: (pedidoId: string, novoStatus: StatusPedido, motivoCancelamento?: string) => void;
  // andamento da entrega própria: saiu pra entrega / entregue (sem ele os botões de entrega não aparecem)
  onEntrega?: (pedidoId: string, novo: "a_caminho" | "entregue") => void;
  // pedidos de cancelamento do cliente (iFood) esperando resposta da loja
  disputas?: Disputa[];
  onResponderDisputa?: (disputaId: string, acao: "aceitar" | "recusar", motivo?: string) => void | Promise<void>;
}) {
  const { lojaSlug } = useParams<{ lojaSlug: string }>();
  const [busca, setBusca] = useState("");
  const [origemFiltro, setOrigemFiltro] = useState<string>("todas");
  const [abertoId, setAbertoId] = useState<string | null>(null);
  const [cancelando, setCancelando] = useState<PedidoAdmin | null>(null);
  const [motivosIfood, setMotivosIfood] = useState<MotivoCancelamentoIfood[] | null>(null);
  const [motivoEscolhido, setMotivoEscolhido] = useState("");
  const [erroMotivos, setErroMotivos] = useState<string | null>(null);
  const [recusando, setRecusando] = useState<Disputa | null>(null);
  const [motivoRecusa, setMotivoRecusa] = useState("");
  const [respondendo, setRespondendo] = useState(false);
  const [agora, setAgora] = useState(() => Date.now());
  const [balcao, setBalcao] = useState(false);
  const [abaMobile, setAbaMobile] = useState<Coluna>("preparo");
  const autoImpressao = useAutoImpressao(lojaSlug, nomeLoja, pedidos);

  // "há X min" atualiza sozinho sem precisar recarregar a tela; com pedido de
  // cancelamento pendente, a contagem regressiva anda de segundo em segundo.
  const temDisputa = disputas.length > 0;
  useEffect(() => {
    const t = setInterval(() => setAgora(Date.now()), temDisputa ? 1_000 : 15_000);
    return () => clearInterval(t);
  }, [temDisputa]);

  const disputaDoPedido = (p: PedidoAdmin) => disputas.find((d) => d.pedido_id === p.id);

  async function responder(disputa: Disputa, acao: "aceitar" | "recusar", motivo?: string) {
    setRespondendo(true);
    try {
      await onResponderDisputa?.(disputa.id, acao, motivo);
    } finally {
      setRespondendo(false);
      setRecusando(null);
      setMotivoRecusa("");
    }
  }

  // origens que existem entre os pedidos do quadro (pro filtro só mostrar o que tem).
  const origensPresentes = useMemo(() => {
    const set = new Set<string>();
    pedidos.forEach((p) => colunaDoPedido(p) && set.add(p.origem ?? "proprio"));
    return [...set].sort();
  }, [pedidos]);

  const colunas = useMemo(() => {
    const q = busca.trim().toLowerCase();
    const hoje = diaSP(agora);
    const grupos: Record<Coluna, PedidoAdmin[]> = { preparo: [], pronto: [], entrega: [], finalizado: [] };
    for (const p of pedidos) {
      const col = colunaDoPedido(p);
      if (!col) continue;
      if (col === "finalizado" && diaSP(p.criado_em) !== hoje) continue;
      if (origemFiltro !== "todas" && (p.origem ?? "proprio") !== origemFiltro) continue;
      if (q && !(p.cliente_nome.toLowerCase().includes(q) || p.id.toLowerCase().includes(q) || (p.origem_codigo ?? "").toLowerCase().includes(q))) continue;
      grupos[col].push(p);
    }
    // quem espera há mais tempo fica no topo; o finalizado mostra o mais recente primeiro.
    const ts = (p: PedidoAdmin) => new Date(p.criado_em).getTime();
    (["preparo", "pronto", "entrega"] as Coluna[]).forEach((c) => grupos[c].sort((a, b) => ts(a) - ts(b)));
    grupos.finalizado.sort((a, b) => ts(b) - ts(a));
    grupos.finalizado = grupos.finalizado.slice(0, MAX_FINALIZADOS);
    return grupos;
  }, [pedidos, busca, origemFiltro, agora]);

  const aberto = abertoId ? pedidos.find((p) => p.id === abertoId) : undefined;
  const pedidosPorCliente = useMemo(() => {
    const m = new Map<string, number>();
    pedidos.filter((p) => p.status !== "cancelado" && p.cliente_id).forEach((p) => m.set(p.cliente_id!, (m.get(p.cliente_id!) ?? 0) + 1));
    return m;
  }, [pedidos]);

  // Pedido do iFood: o iFood diz quais motivos aceita pra cada pedido e o lojista escolhe um.
  const cancelandoIfood = cancelando?.origem === "ifood";
  const pedidoDosMotivos = useRef<string | null>(null);
  function abrirCancelamento(p: PedidoAdmin) {
    setCancelando(p);
    setMotivosIfood(null);
    setMotivoEscolhido("");
    setErroMotivos(null);
    pedidoDosMotivos.current = p.id;
    if (p.origem !== "ifood") return;
    buscarMotivosCancelamentoIfood(p.id)
      .then((m) => pedidoDosMotivos.current === p.id && setMotivosIfood(m))
      .catch((e) => pedidoDosMotivos.current === p.id && setErroMotivos(e instanceof Error ? e.message : "Não foi possível buscar os motivos no iFood."));
  }

  function confirmarCancelamento() {
    if (!cancelando) return;
    onAvancar(cancelando.id, "cancelado", cancelandoIfood ? motivoEscolhido : undefined);
    setCancelando(null);
    setAbertoId(null);
  }

  /** Próximo passo do pedido, conforme a coluna (null = nada a fazer). */
  function proximoPasso(p: PedidoAdmin): { rotulo: string; executar: () => void } | null {
    switch (colunaDoPedido(p)) {
      case "preparo":
        return { rotulo: "Marcar como pronto", executar: () => onAvancar(p.id, "finalizado") };
      case "pronto":
        if (temEtapaDeEntrega(p)) {
          return onEntrega ? { rotulo: "Saiu para entrega", executar: () => onEntrega(p.id, "a_caminho") } : null;
        }
        return {
          rotulo: ehEntrega(p) ? "Entregador retirou" : "Cliente retirou",
          executar: () => onAvancar(p.id, "retirado"),
        };
      case "entrega":
        return onEntrega ? { rotulo: "Entregue ao cliente", executar: () => onEntrega(p.id, "entregue") } : null;
      default:
        return null;
    }
  }

  const totalNoQuadro = colunas.preparo.length + colunas.pronto.length + colunas.entrega.length;
  const atrasados = colunas.preparo.filter((p) => estadoSla(p, agora)?.tom === "atrasado").length;
  const tempoMedio = colunas.preparo.length
    ? Math.round(colunas.preparo.reduce((soma, p) => soma + (agora - new Date(p.criado_em).getTime()), 0) / colunas.preparo.length / 60_000)
    : 0;
  const algumDialogo = !!aberto || !!cancelando || !!recusando;

  // F alterna o Modo Balcão, Esc sai; N avança o pedido aberto
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const alvo = e.target as HTMLElement;
      if (["INPUT", "TEXTAREA", "SELECT"].includes(alvo.tagName) || e.metaKey || e.ctrlKey || e.altKey) return;
      const tecla = e.key.toLowerCase();
      if (tecla === "n" && aberto) {
        const passo = proximoPasso(aberto);
        if (passo) {
          passo.executar();
          setAbertoId(null);
        }
      } else if (tecla === "f" && !algumDialogo) {
        setBalcao((v) => !v);
      } else if (e.key === "Escape" && balcao && !algumDialogo) {
        setBalcao(false);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  function cartao(p: PedidoAdmin, col: Coluna, grande?: boolean) {
    const passo = proximoPasso(p);
    const disputa = disputaDoPedido(p);
    const sla = col === "preparo" ? estadoSla(p, agora) : null;
    const atrasado = sla?.tom === "atrasado";
    const novo = col === "preparo" && agora - new Date(p.criado_em).getTime() < 120_000;
    return (
      <article
        key={p.id}
        className={cn(
          "overflow-hidden rounded-xl border bg-admin-card text-admin-foreground shadow-[0_1px_2px_oklch(0.22_0.018_25/6%)] transition-shadow hover:shadow-[0_6px_16px_oklch(0.22_0.018_25/10%)]",
          disputa || atrasado ? "border-admin-destructive/60" : novo ? "border-admin-primary/50 ring-2 ring-admin-primary/15" : "border-admin-border",
        )}
      >
        {/* picote de comanda */}
        <div className="h-2 bg-[radial-gradient(circle_at_6px_0,transparent_5px,var(--admin-muted)_5.5px)] bg-[length:12px_8px]" aria-hidden />
        <button type="button" onClick={() => setAbertoId(p.id)} className="block w-full px-4 pb-3 pt-2 text-left">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-x-2">
                <p className={cn("font-extrabold tabular-nums", grande ? "text-3xl" : "text-xl")}>{codigoPedido(p)}</p>
                {novo && (
                  <span className="rounded-full bg-admin-primary px-2 py-0.5 text-[10px] font-extrabold uppercase text-admin-primary-foreground">Novo</span>
                )}
              </div>
              <p className={cn("mt-0.5 truncate font-bold", grande && "text-lg")}>{p.cliente_nome}</p>
            </div>
            <div className="flex shrink-0 flex-col items-end gap-1.5">
              <OrigemBadge origem={p.origem} />
              <span className="inline-flex items-center gap-1 text-xs font-bold text-admin-muted-foreground">
                {ehEntrega(p) ? <Bike className="size-3.5" /> : <Store className="size-3.5" />}
                {ehEntrega(p) ? "Entrega" : "Retirada"}
              </span>
            </div>
          </div>
          {disputa && (
            <p className="mt-3 inline-flex items-center gap-1 rounded bg-admin-destructive-soft px-2 py-1 text-xs font-extrabold text-admin-destructive">
              <AlertTriangle className="size-3.5" /> Cliente pediu cancelar · {formatarRestante(disputa.expira_em, agora)}
            </p>
          )}
          <p className={cn("mt-3 line-clamp-3 border-y border-dashed border-admin-border py-3", grande ? "text-base" : "text-sm")}>{resumoItens(p)}</p>
          <div className="mt-3 flex items-center justify-between text-sm">
            <span className="inline-flex items-center gap-1 text-admin-muted-foreground">
              <Clock className="size-3.5" /> {formatarDecorrido(p.criado_em, agora)}
            </span>
            <b className="tabular-nums">{formatMoney(p.valor_total)}</b>
          </div>
          {sla && (
            <div className="mt-3">
              <BarraSla p={p} agora={agora} grande={grande} />
              <p className="mt-1 text-xs text-admin-muted-foreground">Pronto às {formatHora(p.pronto_estimado_em!)}</p>
            </div>
          )}
        </button>
        {col === "entrega" && onEntrega && ehEntregaPropria(p) && <RastreioBotoes pedido={p} grande={grande} />}
        {passo && (
          <div className="px-4 pb-4">
            <Button className={cn("w-full font-extrabold", grande ? "h-14 text-base" : "h-11")} onClick={passo.executar}>
              {passo.rotulo}
              <Check />
            </Button>
          </div>
        )}
      </article>
    );
  }

  function quadro(grande?: boolean) {
    return (
      <div className={cn("grid gap-4 lg:grid-cols-4", grande && "gap-5")}>
        {COLUNAS.map((col) => {
          const lista = colunas[col.id];
          const Icon = col.icon;
          return (
            <section
              key={col.id}
              aria-label={col.titulo}
              className={cn(
                "flex-col rounded-2xl p-3",
                grande ? "bg-admin-ink-foreground/10 text-admin-ink-foreground" : "bg-admin-muted/70",
                !grande && abaMobile !== col.id ? "hidden lg:flex" : "flex",
              )}
            >
              <header className="flex items-center justify-between gap-3 px-1 pb-3 pt-1">
                <div className="flex min-w-0 items-center gap-2.5">
                  <span
                    className={cn(
                      "grid size-9 shrink-0 place-items-center rounded-lg",
                      col.id === "preparo" ? "bg-admin-primary text-admin-primary-foreground" : "bg-admin-card text-admin-foreground",
                    )}
                  >
                    <Icon className="size-4" />
                  </span>
                  <div className="min-w-0">
                    <h2 className={cn("font-extrabold", grande && "text-xl")}>{col.titulo}</h2>
                    <p className={cn("truncate text-xs", grande ? "text-admin-ink-muted" : "text-admin-muted-foreground")}>{col.dica}</p>
                  </div>
                </div>
                <span className="grid size-8 place-items-center rounded-full bg-admin-card text-sm font-extrabold tabular-nums text-admin-foreground">
                  {lista.length}
                </span>
              </header>
              <div className={cn("min-h-24 flex-1 space-y-3 overflow-y-auto", !grande && "max-h-[68vh]")}>
                {lista.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-admin-border bg-admin-card/70 text-admin-foreground">
                    <EmptyState
                      illustration="grill"
                      title={col.id === "preparo" && totalNoQuadro === 0 ? "Fila livre" : "Nada por aqui"}
                      description={col.vazio}
                    />
                  </div>
                ) : (
                  lista.map((p) => cartao(p, col.id, grande))
                )}
              </div>
            </section>
          );
        })}
      </div>
    );
  }

  const relogio = new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" }).format(new Date(agora));

  return (
    <AppShell lojaSlug={lojaSlug} nomeLoja={nomeLoja}>
      <div className="space-y-5">
        <PageHeader
          title="Pedidos"
          description={
            atrasados > 0
              ? `${atrasados} ${atrasados === 1 ? "pedido passando" : "pedidos passando"} do tempo. Estão no topo da fila.`
              : totalNoQuadro > 0
                ? "Tudo dentro do tempo. Bom ritmo!"
                : "Acompanhe cada pedido do preparo até a entrega, em tempo real."
          }
          action={
            <Button className="h-11" onClick={() => setBalcao(true)}>
              <Maximize2 /> Modo Balcão <kbd className="rounded bg-white/15 px-1.5 text-xs">F</kbd>
            </Button>
          }
        />

        {temDisputa && (
          <div role="alert" className="flex items-start gap-3 rounded-xl bg-admin-destructive px-4 py-3 text-white">
            <AlertTriangle className="mt-0.5 size-5 shrink-0" />
            <div className="text-sm">
              <p className="font-extrabold">
                {disputas.length} pedido{disputas.length > 1 ? "s" : ""} com cancelamento pedido pelo cliente (iFood)
              </p>
              <p>Responda antes do prazo: se ninguém responder, o iFood decide sozinho.</p>
            </div>
          </div>
        )}

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[
            { rotulo: "Em preparo", valor: colunas.preparo.length, tom: "" },
            { rotulo: "Prontos", valor: colunas.pronto.length, tom: "" },
            { rotulo: "Atrasados", valor: atrasados, tom: atrasados ? "text-admin-destructive" : "" },
            { rotulo: "Tempo médio na fila", valor: `${tempoMedio} min`, tom: "" },
          ].map((e) => (
            <div key={e.rotulo} className="rounded-xl border border-admin-border bg-admin-card px-4 py-3 shadow-[0_1px_2px_oklch(0.22_0.018_25/6%)]">
              <p className="text-xs font-bold text-admin-muted-foreground">{e.rotulo}</p>
              <p className={cn("mt-1 text-2xl font-extrabold tabular-nums", e.tom)}>{e.valor}</p>
            </div>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <SearchBox placeholder="Buscar pedido ou cliente" value={busca} onChange={setBusca} className="w-full sm:w-72" />
          {origensPresentes.length > 1 && (
            <div className="flex flex-wrap gap-2">
              <Button variant={origemFiltro === "todas" ? "default" : "outline"} className="h-10" onClick={() => setOrigemFiltro("todas")}>
                Todas as origens
              </Button>
              {origensPresentes.map((o) => (
                <button
                  key={o}
                  type="button"
                  aria-label={`Só pedidos de ${nomeOrigem(o)}`}
                  aria-pressed={origemFiltro === o}
                  onClick={() => setOrigemFiltro(o)}
                  className={cn(
                    "inline-flex h-10 items-center rounded-md border bg-admin-card px-3 transition-colors hover:bg-admin-muted",
                    origemFiltro === o ? "border-admin-primary ring-2 ring-admin-primary" : "border-admin-input",
                  )}
                >
                  <OrigemBadge origem={o} altura={22} />
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="flex gap-2 overflow-x-auto lg:hidden" role="tablist" aria-label="Etapas do pedido">
          {COLUNAS.map((col) => (
            <Button
              key={col.id}
              role="tab"
              aria-selected={abaMobile === col.id}
              variant={abaMobile === col.id ? "default" : "outline"}
              className="h-11 shrink-0"
              onClick={() => setAbaMobile(col.id)}
            >
              {col.titulo}
              <span className="rounded-full bg-black/10 px-1.5 tabular-nums">{colunas[col.id].length}</span>
            </Button>
          ))}
        </div>

        {quadro()}

        <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-xl border border-admin-border bg-admin-card px-4 sm:max-w-md">
          <Printer className="size-4 text-admin-muted-foreground" />
          <span className="flex-1 text-sm font-bold">Imprimir pedidos novos neste aparelho</span>
          <Switch
            checked={autoImpressao.ativo}
            onCheckedChange={autoImpressao.alternar}
            aria-label="Imprimir pedidos novos automaticamente"
          />
        </label>
      </div>

      {balcao && (
        <div className="fixed inset-0 z-40 overflow-y-auto bg-admin-ink p-4 text-admin-ink-foreground sm:p-6">
          <div className="mb-5 flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-x-8 gap-y-2">
              <p className="text-5xl font-extrabold tabular-nums">{relogio}</p>
              <div className="flex flex-wrap gap-x-5 text-sm font-bold text-admin-ink-muted">
                <span><b className="text-2xl text-admin-ink-foreground">{colunas.preparo.length}</b> em preparo</span>
                <span><b className="text-2xl text-admin-ink-foreground">{colunas.pronto.length}</b> prontos</span>
                {colunas.entrega.length > 0 && <span><b className="text-2xl text-admin-ink-foreground">{colunas.entrega.length}</b> em entrega</span>}
                {atrasados > 0 && <span className="text-admin-destructive"><b className="text-2xl">{atrasados}</b> atrasados</span>}
              </div>
            </div>
            <Button
              variant="outline"
              className="h-12 border-admin-ink-muted/40 bg-transparent text-admin-ink-foreground hover:bg-admin-ink-foreground/10"
              onClick={() => setBalcao(false)}
            >
              <Minimize2 /> Sair do Modo Balcão <kbd className="ml-1 rounded bg-admin-ink-foreground/10 px-1.5 text-xs">Esc</kbd>
            </Button>
          </div>
          {quadro(true)}
        </div>
      )}

      <Dialog open={!!aberto} onOpenChange={(v) => !v && setAbertoId(null)}>
        {aberto && (
          <DialogContent className="max-h-[92vh] max-w-2xl overflow-y-auto">
            <DialogHeader className="text-left">
              <div className="flex items-center gap-2">
                <OrigemBadge origem={aberto.origem} altura={22} />
                <DialogTitle className="text-2xl font-extrabold">
                  {codigoPedido(aberto)} {aberto.cliente_nome}
                </DialogTitle>
              </div>
              <DialogDescription>
                {rotuloStatusPedido(aberto)}
                {aberto.status === "em_preparo" && aberto.pronto_estimado_em ? ` · pronto às ${formatHora(aberto.pronto_estimado_em)}` : ""}
              </DialogDescription>
            </DialogHeader>

            {disputaDoPedido(aberto) && (
              <div className="space-y-3 rounded-lg border border-admin-destructive bg-admin-destructive-soft p-4">
                <p className="flex items-center gap-2 text-sm font-extrabold text-admin-destructive">
                  <AlertTriangle className="size-4" /> O cliente pediu para cancelar este pedido
                </p>
                {disputaDoPedido(aberto)!.mensagem && <p className="text-sm">&ldquo;{disputaDoPedido(aberto)!.mensagem}&rdquo;</p>}
                <p className="text-sm font-semibold">
                  Responda em <span className="tabular-nums">{formatarRestante(disputaDoPedido(aberto)!.expira_em, agora)}</span>
                  {disputaDoPedido(aberto)!.acao_timeout ? ` — sem resposta, o iFood ${rotuloTimeout(disputaDoPedido(aberto)!.acao_timeout!)}` : ""}
                </p>
                <div className="flex flex-wrap gap-2">
                  <Button
                    className="h-11 bg-admin-destructive text-white hover:bg-admin-destructive/90"
                    disabled={respondendo}
                    onClick={() => responder(disputaDoPedido(aberto)!, "aceitar")}
                  >
                    Aceitar cancelamento
                  </Button>
                  <Button variant="outline" className="h-11" disabled={respondendo} onClick={() => setRecusando(disputaDoPedido(aberto)!)}>
                    Recusar
                  </Button>
                </div>
              </div>
            )}

            <div className="flex flex-wrap gap-2">
              {podeCancelar(aberto.status) && (
                <Button className="h-11 bg-admin-destructive text-white hover:bg-admin-destructive/90" onClick={() => abrirCancelamento(aberto)}>
                  <X /> Cancelar pedido
                </Button>
              )}
              <Button variant="outline" className="h-11" onClick={() => imprimirComanda(aberto, nomeLoja)}>
                <Printer /> Imprimir
              </Button>
            </div>

            <DetalhePedidoCorpo pedido={aberto} totalPedidosDoCliente={aberto.cliente_id ? pedidosPorCliente.get(aberto.cliente_id) : undefined} />

            {proximoPasso(aberto) && (
              <div className="flex justify-end border-t border-admin-border pt-4">
                <Button
                  className="h-12 px-8"
                  onClick={() => {
                    proximoPasso(aberto)!.executar();
                    setAbertoId(null);
                  }}
                >
                  {proximoPasso(aberto)!.rotulo}
                </Button>
              </div>
            )}
          </DialogContent>
        )}
      </Dialog>

      <Dialog open={!!recusando} onOpenChange={(v) => !v && setRecusando(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader className="text-left">
            <DialogTitle>Recusar o cancelamento?</DialogTitle>
            <DialogDescription>O iFood vai ouvir o cliente. Explique o motivo: ele é enviado junto com a recusa.</DialogDescription>
          </DialogHeader>
          <textarea
            aria-label="Motivo da recusa"
            value={motivoRecusa}
            onChange={(e) => setMotivoRecusa(e.target.value)}
            rows={3}
            maxLength={255}
            placeholder="Ex.: o pedido já saiu da cozinha"
            className="w-full resize-none rounded-md border border-admin-input bg-admin-card px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-admin-ring"
          />
          <DialogFooter className="gap-2">
            <Button variant="outline" className="h-11" onClick={() => setRecusando(null)}>
              Voltar
            </Button>
            <Button className="h-11" disabled={!motivoRecusa.trim() || respondendo} onClick={() => recusando && responder(recusando, "recusar", motivoRecusa)}>
              Recusar cancelamento
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!cancelando} onOpenChange={(v) => !v && setCancelando(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader className="text-left">
            <DialogTitle>Cancelar pedido {cancelando ? codigoPedido(cancelando) : ""}?</DialogTitle>
            <DialogDescription>{cancelando?.origem === "ifood" ? "O iFood será avisado do cancelamento. Esta ação não pode ser desfeita." : "O cliente verá o pedido como cancelado. Esta ação não pode ser desfeita."}</DialogDescription>
          </DialogHeader>
          {cancelandoIfood && (
            <fieldset className="space-y-2">
              <legend className="mb-1 text-sm font-semibold text-admin-foreground">Motivo do cancelamento</legend>
              {!motivosIfood && !erroMotivos && <p className="text-sm text-admin-muted-foreground">Buscando os motivos no iFood...</p>}
              {erroMotivos && (
                <p role="alert" className="text-sm font-medium text-admin-destructive">
                  {erroMotivos}
                </p>
              )}
              {motivosIfood?.length === 0 && (
                <p className="text-sm text-admin-muted-foreground">O iFood não liberou nenhum motivo para este pedido.</p>
              )}
              {motivosIfood?.map((m) => (
                <label key={m.codigo} className="flex cursor-pointer items-start gap-2 rounded-md border border-admin-input px-3 py-2 text-sm has-[:checked]:border-admin-primary">
                  <input
                    type="radio"
                    name="motivo-cancelamento"
                    value={m.codigo}
                    checked={motivoEscolhido === m.codigo}
                    onChange={() => setMotivoEscolhido(m.codigo)}
                    className="mt-0.5"
                  />
                  <span>{m.descricao || m.codigo}</span>
                </label>
              ))}
            </fieldset>
          )}
          <DialogFooter className="gap-2">
            <Button variant="outline" className="h-11" onClick={() => setCancelando(null)}>
              Manter pedido
            </Button>
            <Button
              className="h-11 bg-admin-destructive text-white hover:bg-admin-destructive/90"
              disabled={cancelandoIfood && !motivoEscolhido}
              onClick={confirmarCancelamento}
            >
              Cancelar pedido
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AppShell>
  );
}
