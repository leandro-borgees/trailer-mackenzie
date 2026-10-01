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
import { AlertTriangle, Bike, Clock, Printer, Store, X } from "lucide-react";
import { Button } from "@/components/ui/shadcn/button";
import { Switch } from "@/components/ui/shadcn/switch";
import { imprimirComanda } from "@/lib/impressao/comanda";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/shadcn/dialog";
import { AppShell } from "@/components/admin/mesaviva/app-shell";
import { OrigemBadge } from "@/components/admin/mesaviva/origem-badge";
import { PageHeader, SearchBox } from "@/components/admin/mesaviva/shared";
import { formatHora, formatMoney } from "@/lib/format";
import { cn } from "@/lib/cn";
import { nomeOrigem } from "@/lib/integracoes/origens";
import type { Disputa, PedidoAdmin, StatusPedido } from "@/lib/types";
import { DetalhePedidoCorpo, formatarDecorrido, resumoItens } from "./pedido-comum";
import { ehEntregaPropria, rotuloStatusPedido } from "@/lib/entrega/pedido";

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
  if (p.status === "finalizado") return ehEntregaPropria(p) && p.entrega_status === "a_caminho" ? "entrega" : "pronto";
  if (p.status === "retirado") return "finalizado";
  return null;
}

const COLUNAS: { id: Coluna; titulo: string; dica: string; cor: string }[] = [
  { id: "preparo", titulo: "Preparo", dica: "na cozinha", cor: "bg-admin-info" },
  { id: "pronto", titulo: "Pronto", dica: "aguardando retirada ou entregador", cor: "bg-admin-success" },
  { id: "entrega", titulo: "Entrega", dica: "saiu para o cliente", cor: "bg-admin-primary" },
  { id: "finalizado", titulo: "Finalizado", dica: "concluídos hoje", cor: "bg-admin-muted-foreground" },
];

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
  onAvancar: (pedidoId: string, novoStatus: StatusPedido) => void;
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
  const [recusando, setRecusando] = useState<Disputa | null>(null);
  const [motivoRecusa, setMotivoRecusa] = useState("");
  const [respondendo, setRespondendo] = useState(false);
  const [agora, setAgora] = useState(() => Date.now());
  const autoImpressao = useAutoImpressao(lojaSlug, nomeLoja, pedidos);

  // "há X min" atualiza sozinho sem precisar recarregar a tela; com pedido de
  // cancelamento pendente, a contagem regressiva anda de segundo em segundo.
  const temDisputa = disputas.length > 0;
  useEffect(() => {
    const t = setInterval(() => setAgora(Date.now()), temDisputa ? 1_000 : 30_000);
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

  function confirmarCancelamento() {
    if (!cancelando) return;
    onAvancar(cancelando.id, "cancelado");
    setCancelando(null);
    setAbertoId(null);
  }

  /** Próximo passo do pedido, conforme a coluna (null = nada a fazer). */
  function proximoPasso(p: PedidoAdmin): { rotulo: string; executar: () => void } | null {
    switch (colunaDoPedido(p)) {
      case "preparo":
        return { rotulo: "Marcar como pronto", executar: () => onAvancar(p.id, "finalizado") };
      case "pronto":
        if (ehEntregaPropria(p)) {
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

  return (
    <AppShell lojaSlug={lojaSlug} nomeLoja={nomeLoja}>
      <div className="space-y-5">
        <PageHeader title="Pedidos Novos" description="Acompanhe cada pedido do preparo até a entrega, em tempo real." />

        {temDisputa && (
          <div role="alert" className="flex items-start gap-3 rounded-lg bg-admin-destructive px-4 py-3 text-white">
            <AlertTriangle className="mt-0.5 size-5 shrink-0" />
            <div className="text-sm">
              <p className="font-extrabold">
                {disputas.length} pedido{disputas.length > 1 ? "s" : ""} com cancelamento pedido pelo cliente (iFood)
              </p>
              <p>Responda antes do prazo: se ninguém responder, o iFood decide sozinho.</p>
            </div>
          </div>
        )}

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

        <div className="-mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-2 lg:mx-0 lg:grid lg:grid-cols-4 lg:overflow-visible lg:px-0">
          {COLUNAS.map((col) => {
            const lista = colunas[col.id];
            return (
              <section
                key={col.id}
                aria-label={col.titulo}
                className="flex min-w-[17.5rem] flex-1 snap-start flex-col rounded-xl border border-admin-border bg-admin-muted/40 lg:min-w-0"
              >
                <header className="flex items-center gap-2 px-3 pt-3">
                  <span className={cn("size-2.5 rounded-full", col.cor)} aria-hidden />
                  <h2 className="text-sm font-extrabold">{col.titulo}</h2>
                  <span className="ml-auto rounded-full bg-admin-card px-2 py-0.5 text-xs font-bold tabular-nums">{lista.length}</span>
                </header>
                <p className="px-3 pb-2 text-xs text-admin-muted-foreground">{col.dica}</p>

                <div className="max-h-[68vh] min-h-24 flex-1 space-y-2 overflow-y-auto px-2 pb-2">
                  {lista.length === 0 ? (
                    <p className="rounded-lg border border-dashed border-admin-border px-3 py-6 text-center text-xs text-admin-muted-foreground">
                      {col.id === "preparo" && totalNoQuadro === 0 ? "Fila livre. Pedido novo aparece aqui." : "Nenhum pedido"}
                    </p>
                  ) : (
                    lista.map((p) => {
                      const passo = proximoPasso(p);
                      const disputa = disputaDoPedido(p);
                      const atrasado =
                        col.id === "preparo" && !!p.pronto_estimado_em && new Date(p.pronto_estimado_em).getTime() < agora;
                      return (
                        <article
                          key={p.id}
                          className={cn(
                            "rounded-lg border bg-admin-card p-3 shadow-sm transition-colors",
                            disputa ? "border-admin-destructive" : "border-admin-border",
                          )}
                        >
                          <button type="button" onClick={() => setAbertoId(p.id)} className="block w-full text-left">
                            <div className="flex items-center justify-between gap-2">
                              <OrigemBadge origem={p.origem} />
                              <span className="inline-flex items-center gap-1 text-xs font-semibold text-admin-muted-foreground">
                                {ehEntrega(p) ? <Bike className="size-3.5" /> : <Store className="size-3.5" />}
                                {ehEntrega(p) ? "Entrega" : "Retirada"} · {codigoPedido(p)}
                              </span>
                            </div>
                            <p className="mt-2 truncate font-extrabold">{p.cliente_nome}</p>
                            <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-xs text-admin-muted-foreground">
                              <Clock className="size-3.5" />
                              {formatarDecorrido(p.criado_em, agora)}
                              {col.id === "preparo" && p.pronto_estimado_em && (
                                <span className={cn(atrasado && "font-bold text-admin-destructive")}>
                                  · {atrasado ? "atrasado, previsto" : "pronto às"} {formatHora(p.pronto_estimado_em)}
                                </span>
                              )}
                            </p>
                            {disputa && (
                              <p className="mt-2 inline-flex items-center gap-1 rounded bg-admin-destructive-soft px-2 py-0.5 text-xs font-bold text-admin-destructive">
                                <AlertTriangle className="size-3.5" /> Cliente pediu cancelar · {formatarRestante(disputa.expira_em, agora)}
                              </p>
                            )}
                            <p className="mt-2 line-clamp-2 text-sm text-admin-muted-foreground">{resumoItens(p)}</p>
                            <p className="mt-1 text-sm font-extrabold">{formatMoney(p.valor_total)}</p>
                          </button>
                          {passo && (
                            <Button className="mt-3 h-10 w-full" onClick={passo.executar}>
                              {passo.rotulo}
                            </Button>
                          )}
                        </article>
                      );
                    })
                  )}
                </div>
              </section>
            );
          })}
        </div>

        <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg border border-admin-border bg-admin-card px-4 sm:max-w-md">
          <Printer className="size-4 text-admin-muted-foreground" />
          <span className="flex-1 text-sm font-bold">Imprimir pedidos novos neste aparelho</span>
          <Switch
            checked={autoImpressao.ativo}
            onCheckedChange={autoImpressao.alternar}
            aria-label="Imprimir pedidos novos automaticamente"
          />
        </label>
      </div>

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
                <Button className="h-11 bg-admin-destructive text-white hover:bg-admin-destructive/90" onClick={() => setCancelando(aberto)}>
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
          <DialogFooter className="gap-2">
            <Button variant="outline" className="h-11" onClick={() => setCancelando(null)}>
              Manter pedido
            </Button>
            <Button className="h-11 bg-admin-destructive text-white hover:bg-admin-destructive/90" onClick={confirmarCancelamento}>
              Cancelar pedido
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AppShell>
  );
}
