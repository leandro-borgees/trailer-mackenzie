"use client";

// "Pedidos Novos": fila de produção em lista + detalhe (master-detail). Dado
// real via AdminPedidosSupabase (realtime) ou mock via AdminPedidosMock.
// O pedido pago já entra "em_preparo" (sem etapa de aceite): a loja só marca
// como pronto (finalizado) ou cancela. "recebido" só existe em pedidos
// antigos, então cai junto com "Em preparo". "finalizado" = pronto aguardando
// retirada; ao entregar vira "retirado" e sai da fila. aguardando_pagamento não
// aparece: vw_pedidos_admin já filtra pra pedidos pagos. Cancelados e retirados
// ficam em "Pedidos Históricos".
import { codigoPedido } from "@/lib/pedidos/codigo";
import { useEffect, useMemo, useRef, useState } from "react";
import { useParams } from "next/navigation";
import { AlertTriangle, ArrowLeft, Printer, X } from "lucide-react";
import { Button } from "@/components/ui/shadcn/button";
import { Switch } from "@/components/ui/shadcn/switch";
import { imprimirComanda } from "@/lib/impressao/comanda";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/shadcn/dialog";
import { AppShell } from "@/components/admin/mesaviva/app-shell";
import { EmptyState, PageHeader, SearchBox } from "@/components/admin/mesaviva/shared";
import { formatHora, formatMoney } from "@/lib/format";
import { cn } from "@/lib/cn";
import type { Disputa, PedidoAdmin, StatusPedido } from "@/lib/types";
import { DetalhePedidoCorpo, formatarDecorrido, resumoItens } from "./pedido-comum";
import { ehEntregaPropria, rotuloStatusPedido } from "@/lib/entrega/pedido";

type Filtro = "todos" | "preparo" | "prontos";

const emPreparoStatus: StatusPedido[] = ["em_preparo", "recebido"];
const emAndamento = (p: PedidoAdmin) => p.status === "finalizado" || emPreparoStatus.includes(p.status);
// Só dá pra cancelar enquanto o pedido ainda não ficou pronto.
const podeCancelar = (status: StatusPedido) => emPreparoStatus.includes(status);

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
  const [filtro, setFiltro] = useState<Filtro>("todos");
  const [selecionadoId, setSelecionadoId] = useState<string | null>(null);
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

  const fila = useMemo(() => {
    const q = busca.trim().toLowerCase();
    return pedidos
      .filter(emAndamento)
      .filter((p) => filtro === "todos" || (filtro === "preparo" ? emPreparoStatus.includes(p.status) : p.status === "finalizado"))
      .filter((p) => !q || p.cliente_nome.toLowerCase().includes(q) || p.id.toLowerCase().includes(q) || (p.origem_codigo ?? "").toLowerCase().includes(q))
      // o pedido mais antigo fica no topo, independente do status.
      .sort((a, b) => new Date(a.criado_em).getTime() - new Date(b.criado_em).getTime());
  }, [pedidos, busca, filtro]);

  const qtdPreparo = pedidos.filter((p) => emPreparoStatus.includes(p.status)).length;
  const qtdProntos = pedidos.filter((p) => p.status === "finalizado").length;
  const escolhido = selecionadoId ? fila.find((p) => p.id === selecionadoId) : undefined;
  // no desktop o detalhe mostra o primeiro da fila enquanto nada foi escolhido.
  const atual = escolhido ?? fila[0];
  const detalheAberto = !!escolhido;
  const pedidosPorCliente = useMemo(() => {
    const m = new Map<string, number>();
    pedidos.filter((p) => p.status !== "cancelado" && p.cliente_id).forEach((p) => m.set(p.cliente_id!, (m.get(p.cliente_id!) ?? 0) + 1));
    return m;
  }, [pedidos]);

  function confirmarCancelamento() {
    if (!cancelando) return;
    onAvancar(cancelando.id, "cancelado");
    setCancelando(null);
    setSelecionadoId(null);
  }

  return (
    <AppShell lojaSlug={lojaSlug} nomeLoja={nomeLoja}>
      <div className="space-y-5">
        <PageHeader title="Pedidos Novos" description="Pedidos em preparo e prontos (para retirada ou entrega), em tempo real." />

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

        <div className="grid gap-4 lg:grid-cols-[minmax(0,380px)_minmax(0,1fr)]">
          <section className={cn("space-y-3", detalheAberto && "hidden lg:block")}>
            <SearchBox placeholder="Buscar pedido ou cliente" value={busca} onChange={setBusca} />
            <div className="flex gap-2 overflow-x-auto">
              {(
                [
                  ["todos", `Todos (${qtdPreparo + qtdProntos})`],
                  ["preparo", `Em preparo (${qtdPreparo})`],
                  ["prontos", `Prontos (${qtdProntos})`],
                ] as [Filtro, string][]
              ).map(([id, label]) => (
                <Button key={id} variant={filtro === id ? "default" : "outline"} className="h-10 flex-none" onClick={() => setFiltro(id)}>
                  {label}
                </Button>
              ))}
            </div>

            {fila.length === 0 ? (
              <div className="rounded-lg border border-dashed border-admin-border bg-admin-card">
                <EmptyState title="Fila livre" description="Nenhum pedido novo agora." />
              </div>
            ) : (
              <div className="max-h-[68vh] space-y-2 overflow-y-auto pr-1">
                {fila.map((p) => {
                  const ativo = atual?.id === p.id;
                  const pronto = p.status === "finalizado";
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => setSelecionadoId(p.id)}
                      className={cn(
                        "block w-full rounded-lg border bg-admin-card p-3 text-left transition-colors hover:bg-admin-muted/50",
                        ativo ? "border-admin-primary ring-1 ring-admin-primary" : "border-admin-border",
                      )}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <p className="font-extrabold">
                          {codigoPedido(p)} · {p.cliente_nome}
                        </p>
                        <span
                          className={cn(
                            "flex-none rounded px-2 py-0.5 text-xs font-bold text-white",
                            pronto ? "bg-admin-success" : "bg-admin-info",
                          )}
                        >
                          {pronto ? rotuloStatusPedido(p) : "Em preparo"}
                        </span>
                      </div>
                      <p className="mt-1 text-sm text-admin-muted-foreground">{formatarDecorrido(p.criado_em, agora)}</p>
                      {disputaDoPedido(p) && (
                        <p className="mt-1 inline-flex items-center gap-1 rounded bg-admin-destructive-soft px-2 py-0.5 text-xs font-bold text-admin-destructive">
                          <AlertTriangle className="size-3.5" /> Cliente pediu cancelar · {formatarRestante(disputaDoPedido(p)!.expira_em, agora)}
                        </p>
                      )}
                      {p.cliente_celular && (
                        <p className="mt-2 text-sm">
                          <b>Telefone:</b> {p.cliente_celular}
                        </p>
                      )}
                      <p className="text-sm">
                        <b>Valor:</b> {formatMoney(p.valor_total)}
                      </p>
                      <p className="mt-1 line-clamp-2 text-sm text-admin-muted-foreground">{resumoItens(p)}</p>
                    </button>
                  );
                })}
              </div>
            )}

            <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg border border-admin-border bg-admin-card px-4">
              <Printer className="size-4 text-admin-muted-foreground" />
              <span className="flex-1 text-sm font-bold">Imprimir pedidos novos neste aparelho</span>
              <Switch
                checked={autoImpressao.ativo}
                onCheckedChange={autoImpressao.alternar}
                aria-label="Imprimir pedidos novos automaticamente"
              />
            </label>
          </section>

          <section className={cn("min-w-0", !detalheAberto && "hidden lg:block")}>
            {atual ? (
              <div className="space-y-5 rounded-2xl border border-admin-border bg-admin-card p-4 sm:p-6">
                <Button variant="ghost" className="h-10 lg:hidden" onClick={() => setSelecionadoId(null)}>
                  <ArrowLeft /> Voltar à lista
                </Button>
                <div className="border-b border-admin-border pb-4">
                  <h2 className="text-2xl font-extrabold">
                    {codigoPedido(atual)} {atual.cliente_nome}
                  </h2>
                  <p className="text-sm text-admin-muted-foreground">
                    {rotuloStatusPedido(atual)}
                    {atual.status === "em_preparo" && atual.pronto_estimado_em
                      ? ` · pronto às ${formatHora(atual.pronto_estimado_em)}`
                      : ""}
                  </p>
                </div>
                {disputaDoPedido(atual) && (
                  <div className="space-y-3 rounded-lg border border-admin-destructive bg-admin-destructive-soft p-4">
                    <p className="flex items-center gap-2 text-sm font-extrabold text-admin-destructive">
                      <AlertTriangle className="size-4" /> O cliente pediu para cancelar este pedido
                    </p>
                    {disputaDoPedido(atual)!.mensagem && <p className="text-sm">&ldquo;{disputaDoPedido(atual)!.mensagem}&rdquo;</p>}
                    <p className="text-sm font-semibold">
                      Responda em <span className="tabular-nums">{formatarRestante(disputaDoPedido(atual)!.expira_em, agora)}</span>
                      {disputaDoPedido(atual)!.acao_timeout ? ` — sem resposta, o iFood ${rotuloTimeout(disputaDoPedido(atual)!.acao_timeout!)}` : ""}
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <Button
                        className="h-11 bg-admin-destructive text-white hover:bg-admin-destructive/90"
                        disabled={respondendo}
                        onClick={() => responder(disputaDoPedido(atual)!, "aceitar")}
                      >
                        Aceitar cancelamento
                      </Button>
                      <Button variant="outline" className="h-11" disabled={respondendo} onClick={() => setRecusando(disputaDoPedido(atual)!)}>
                        Recusar
                      </Button>
                    </div>
                  </div>
                )}
                <div className="flex flex-wrap gap-2">
                  {podeCancelar(atual.status) && (
                    <Button className="h-11 bg-admin-destructive text-white hover:bg-admin-destructive/90" onClick={() => setCancelando(atual)}>
                      <X /> Cancelar pedido
                    </Button>
                  )}
                  <Button variant="outline" className="h-11" onClick={() => imprimirComanda(atual, nomeLoja)}>
                    <Printer /> Imprimir
                  </Button>
                </div>
                <DetalhePedidoCorpo pedido={atual} totalPedidosDoCliente={atual.cliente_id ? pedidosPorCliente.get(atual.cliente_id) : undefined} />
                {podeCancelar(atual.status) && (
                  <div className="flex justify-end border-t border-admin-border pt-4">
                    <Button className="h-12 px-8" onClick={() => onAvancar(atual.id, "finalizado")}>
                      Marcar como pronto
                    </Button>
                  </div>
                )}
                {atual.status === "finalizado" && ehEntregaPropria(atual) && onEntrega && (
                  <div className="flex justify-end border-t border-admin-border pt-4">
                    {atual.entrega_status === "a_caminho" ? (
                      <Button className="h-12 px-8" onClick={() => onEntrega(atual.id, "entregue")}>
                        Entregue ao cliente
                      </Button>
                    ) : (
                      <Button className="h-12 px-8" onClick={() => onEntrega(atual.id, "a_caminho")}>
                        Saiu para entrega
                      </Button>
                    )}
                  </div>
                )}
                {atual.status === "finalizado" && !ehEntregaPropria(atual) && (
                  <div className="flex justify-end border-t border-admin-border pt-4">
                    <Button className="h-12 px-8" onClick={() => onAvancar(atual.id, "retirado")}>
                      Cliente retirou o pedido
                    </Button>
                  </div>
                )}
              </div>
            ) : (
              <div className="rounded-lg border border-dashed border-admin-border bg-admin-card">
                <EmptyState title="Nenhum pedido selecionado" description="Quando chegar um pedido novo, ele aparece aqui." />
              </div>
            )}
          </section>
        </div>
      </div>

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
