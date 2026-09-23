"use client";

// Fila de produção (visual do protótipo Lovable "MesaViva"). Dado real via
// AdminPedidosSupabase (realtime) ou mock via AdminPedidosMock.
// O pedido pago já entra "em_preparo" (sem etapa de aceite): a loja só marca
// como pronto (finalizado) ou cancela. "recebido" só existe em pedidos
// antigos, então cai na mesma fila de "Em preparo" pra nada sumir da tela.
// aguardando_pagamento não aparece aqui: vw_pedidos_admin já filtra pra
// pedidos pagos.
import { useEffect, useMemo, useRef, useState } from "react";
import { useParams } from "next/navigation";
import {
  AlertTriangle,
  ChefHat,
  PackageCheck,
  Printer,
  ReceiptText,
  ShoppingBag,
  Timer,
  UserRound,
  Wallet,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/shadcn/button";
import { Switch } from "@/components/ui/shadcn/switch";
import { imprimirComanda } from "@/lib/impressao/comanda";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/shadcn/dialog";
import { AppShell } from "@/components/admin/mesaviva/app-shell";
import {
  EmptyState,
  PageHeader,
  SearchBox,
  StatusBadge,
} from "@/components/admin/mesaviva/shared";
import {
  formatDataHora,
  formatHora,
  formatMoney,
  formatNomeItemPedido,
} from "@/lib/format";
import { cn } from "@/lib/cn";
import type { PedidoAdmin, StatusPedido } from "@/lib/types";

const statusLabel: Record<StatusPedido, string> = {
  aguardando_pagamento: "Aguardando pagamento",
  recebido: "Recebido",
  em_preparo: "Em preparo",
  finalizado: "Pronto para retirada",
  cancelado: "Cancelado",
};

const metodoLabel: Record<string, string> = {
  pix: "Pix",
  debito: "Débito",
  credito: "Crédito",
};

// Próxima ação disponível pra cada status real.
const proximaAcao: Partial<
  Record<StatusPedido, { label: string; para: StatusPedido }>
> = {
  recebido: { label: "Marcar como pronto", para: "finalizado" },
  em_preparo: { label: "Marcar como pronto", para: "finalizado" },
};

// Só dá pra cancelar enquanto o pedido ainda não ficou pronto.
const podeCancelar = (status: StatusPedido) =>
  status === "recebido" || status === "em_preparo";

interface Fila {
  id: "preparo" | "prontos";
  titulo: string;
  subtitulo: string;
  status: StatusPedido[];
  Icone: typeof ShoppingBag;
  tom: string;
}

const filas: Fila[] = [
  {
    id: "preparo",
    titulo: "Em preparo",
    subtitulo: "Na cozinha agora",
    status: ["em_preparo", "recebido"],
    Icone: ChefHat,
    tom: "bg-admin-info-soft text-admin-info",
  },
  {
    id: "prontos",
    titulo: "Prontos",
    subtitulo: "Aguardando retirada",
    status: ["finalizado"],
    Icone: PackageCheck,
    tom: "bg-admin-success-soft text-admin-success",
  },
];

function resumoItens(p: PedidoAdmin) {
  return p.itens
    .map(
      (i) =>
        `${i.quantidade}x ${formatNomeItemPedido(i.nome_produto_no_momento, i.tamanho_nome)}`,
    )
    .join(", ");
}

function formatarDecorrido(iso: string, agora: number): string {
  const min = Math.max(
    0,
    Math.floor((agora - new Date(iso).getTime()) / 60_000),
  );
  if (min < 1) return "agora";
  if (min < 60) return `há ${min} min`;
  const h = Math.floor(min / 60);
  return h < 24 ? `há ${h} h` : `há ${Math.floor(h / 24)} d`;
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

export function AdminPedidosView({
  nomeLoja,
  pedidos,
  onAvancar,
}: {
  nomeLoja: string;
  pedidos: PedidoAdmin[];
  onAvancar: (pedidoId: string, novoStatus: StatusPedido) => void;
}) {
  const { lojaSlug } = useParams<{ lojaSlug: string }>();
  const [busca, setBusca] = useState("");
  const [filaMobile, setFilaMobile] = useState<Fila["id"]>("preparo");
  const [selecionado, setSelecionado] = useState<PedidoAdmin | null>(null);
  const [cancelando, setCancelando] = useState<PedidoAdmin | null>(null);
  const [agora, setAgora] = useState(() => Date.now());
  const autoImpressao = useAutoImpressao(lojaSlug, nomeLoja, pedidos);

  // "há X min" atualiza sozinho sem precisar recarregar a tela.
  useEffect(() => {
    const t = setInterval(() => setAgora(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);

  const visiveis = useMemo(() => {
    const q = busca.trim().toLowerCase();
    if (!q) return pedidos;
    return pedidos.filter(
      (p) =>
        p.cliente_nome.toLowerCase().includes(q) ||
        p.id.toLowerCase().includes(q),
    );
  }, [pedidos, busca]);

  const emPreparo = pedidos.filter(
    (p) => p.status === "em_preparo" || p.status === "recebido",
  ).length;
  const cancelados = visiveis.filter((p) => p.status === "cancelado");
  // mantém o modal em sincronia quando o realtime muda o status do pedido aberto
  const aberto = selecionado
    ? (pedidos.find((p) => p.id === selecionado.id) ?? selecionado)
    : null;
  const acaoAberto = aberto ? proximaAcao[aberto.status] : undefined;

  function avancar(p: PedidoAdmin) {
    const acao = proximaAcao[p.status];
    if (acao) onAvancar(p.id, acao.para);
  }

  function confirmarCancelamento() {
    if (!cancelando) return;
    onAvancar(cancelando.id, "cancelado");
    setCancelando(null);
    setSelecionado(null);
  }

  return (
    <AppShell lojaSlug={lojaSlug} nomeLoja={nomeLoja}>
      <div className="space-y-5">
        <PageHeader
          title="Pedidos"
          description="Fila de produção, atualizada em tempo real."
          action={
            emPreparo > 0 ? (
              <div className="flex min-h-11 items-center gap-2 rounded-md bg-admin-info-soft px-3 text-sm font-bold text-admin-info">
                <span className="size-2 animate-pulse rounded-full bg-admin-info" />
                {emPreparo} em preparo
              </div>
            ) : undefined
          }
        />

        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="sm:flex-1">
            <SearchBox
              placeholder="Buscar pedido ou cliente"
              value={busca}
              onChange={setBusca}
            />
          </div>
          <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg border border-admin-border bg-admin-card px-4">
            <Printer className="size-4 text-admin-muted-foreground" />
            <span className="text-sm font-bold">
              Imprimir pedidos novos neste aparelho
            </span>
            <Switch
              checked={autoImpressao.ativo}
              onCheckedChange={autoImpressao.alternar}
              aria-label="Imprimir pedidos novos automaticamente"
            />
          </label>
        </div>

        <div className="flex gap-2 overflow-x-auto lg:hidden">
          {filas.map((f) => (
            <Button
              key={f.id}
              variant={filaMobile === f.id ? "default" : "outline"}
              className="h-11 flex-none"
              onClick={() => setFilaMobile(f.id)}
            >
              {f.titulo}
              <span className="rounded-full bg-white/20 px-1.5 text-xs">
                {visiveis.filter((p) => f.status.includes(p.status)).length}
              </span>
            </Button>
          ))}
        </div>

        <div className="grid gap-4 lg:grid-cols-2">
          {filas.map((f) => (
            <FilaColuna
              key={f.id}
              fila={f}
              pedidos={visiveis.filter((p) => f.status.includes(p.status))}
              agora={agora}
              className={cn(
                "lg:block",
                filaMobile === f.id ? "block" : "hidden",
              )}
              onAbrir={setSelecionado}
              onAvancar={avancar}
              onCancelar={setCancelando}
              onImprimir={(p) => imprimirComanda(p, nomeLoja)}
            />
          ))}
        </div>

        {cancelados.length > 0 && (
          <details className="rounded-lg border border-admin-border bg-admin-card">
            <summary className="flex min-h-12 cursor-pointer items-center justify-between px-4 text-sm font-bold">
              Cancelados
              <span className="rounded-full bg-admin-muted px-2 py-0.5 text-xs">
                {cancelados.length}
              </span>
            </summary>
            <div className="divide-y divide-admin-border border-t border-admin-border">
              {cancelados.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setSelecionado(p)}
                  className="flex min-h-12 w-full items-center justify-between gap-3 px-4 py-2 text-left text-sm"
                >
                  <span className="font-bold">#{p.id.slice(0, 8)}</span>
                  <span className="min-w-0 flex-1 truncate text-admin-muted-foreground">
                    {p.cliente_nome}
                  </span>
                  <span className="text-admin-muted-foreground">
                    {formatMoney(p.valor_total)}
                  </span>
                </button>
              ))}
            </div>
          </details>
        )}
      </div>

      <Dialog open={!!aberto} onOpenChange={(v) => !v && setSelecionado(null)}>
        {aberto && (
          <DialogContent className="max-h-[92vh] max-w-xl overflow-y-auto p-0">
            <DialogHeader className="border-b border-admin-border p-5 pr-12 text-left">
              <div className="flex flex-wrap items-center gap-2">
                <DialogTitle className="text-2xl font-extrabold">
                  Pedido #{aberto.id.slice(0, 8)}
                </DialogTitle>
                <StatusBadge status={statusLabel[aberto.status]} />
              </div>
              <DialogDescription>
                Recebido em {formatDataHora(aberto.criado_em)} ·{" "}
                {formatarDecorrido(aberto.criado_em, agora)}
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-5 p-5">
              <div className="grid grid-cols-2 gap-3">
                <Info
                  Icone={UserRound}
                  rotulo="Cliente"
                  valor={aberto.cliente_nome}
                />
                <Info
                  Icone={Timer}
                  rotulo="Retirada"
                  valor={
                    aberto.status === "em_preparo" && aberto.pronto_estimado_em
                      ? `Pronto às ${formatHora(aberto.pronto_estimado_em)}`
                      : "No balcão"
                  }
                />
              </div>

              <section>
                <p className="mb-2 text-xs font-bold uppercase text-admin-muted-foreground">
                  Itens do pedido
                </p>
                <div className="divide-y divide-admin-border rounded-md border border-admin-border">
                  {aberto.itens.map((i) => (
                    <div
                      key={i.id}
                      className="grid grid-cols-[auto_minmax(0,1fr)_auto] gap-3 p-4"
                    >
                      <b>{i.quantidade}×</b>
                      <div className="min-w-0">
                        <p className="font-semibold">
                          {formatNomeItemPedido(
                            i.nome_produto_no_momento,
                            i.tamanho_nome,
                          )}
                        </p>
                        {i.observacoes && (
                          <p className="mt-1 flex items-start gap-1.5 text-xs text-admin-warning-foreground">
                            <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
                            {i.observacoes}
                          </p>
                        )}
                      </div>
                      <b className="text-sm">
                        {formatMoney(i.preco_no_momento * i.quantidade)}
                      </b>
                    </div>
                  ))}
                </div>
              </section>

              <section className="rounded-md bg-admin-muted p-4">
                <div className="flex items-center gap-2 text-sm text-admin-muted-foreground">
                  <Wallet className="size-4" />
                  {aberto.pagamento_metodo
                    ? metodoLabel[aberto.pagamento_metodo]
                    : aberto.pagamento_gateway}
                </div>
                <div className="mt-3 flex justify-between border-t border-admin-border pt-3 text-lg font-extrabold">
                  <span>Total</span>
                  <span>{formatMoney(aberto.valor_total)}</span>
                </div>
              </section>
            </div>

            {
              <DialogFooter className="sticky bottom-0 gap-2 border-t border-admin-border bg-admin-card p-4">
                <Button
                  variant="outline"
                  className="h-11"
                  onClick={() => imprimirComanda(aberto, nomeLoja)}
                >
                  <Printer /> Imprimir
                </Button>
                {podeCancelar(aberto.status) && (
                  <Button
                    variant="outline"
                    className="h-11 text-admin-destructive"
                    onClick={() => setCancelando(aberto)}
                  >
                    <X /> Cancelar
                  </Button>
                )}
                {acaoAberto && (
                  <Button
                    className="h-11"
                    onClick={() => {
                      avancar(aberto);
                      setSelecionado(null);
                    }}
                  >
                    {acaoAberto.label}
                  </Button>
                )}
              </DialogFooter>
            }
          </DialogContent>
        )}
      </Dialog>

      <Dialog
        open={!!cancelando}
        onOpenChange={(v) => !v && setCancelando(null)}
      >
        <DialogContent className="max-w-md">
          <DialogHeader className="text-left">
            <DialogTitle>
              Cancelar pedido #{cancelando?.id.slice(0, 8)}?
            </DialogTitle>
            <DialogDescription>
              O cliente verá o pedido como cancelado. Esta ação não pode ser
              desfeita.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2">
            <Button
              variant="outline"
              className="h-11"
              onClick={() => setCancelando(null)}
            >
              Manter pedido
            </Button>
            <Button
              className="h-11 bg-admin-destructive text-white hover:bg-admin-destructive/90"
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

function FilaColuna({
  fila,
  pedidos,
  agora,
  className,
  onAbrir,
  onAvancar,
  onCancelar,
  onImprimir,
}: {
  fila: Fila;
  pedidos: PedidoAdmin[];
  agora: number;
  className?: string;
  onAbrir: (p: PedidoAdmin) => void;
  onAvancar: (p: PedidoAdmin) => void;
  onCancelar: (p: PedidoAdmin) => void;
  onImprimir: (p: PedidoAdmin) => void;
}) {
  const { Icone } = fila;
  return (
    <section className={cn("rounded-lg bg-admin-muted/60 p-3", className)}>
      <header className="flex items-center justify-between gap-3 px-1 py-2">
        <div className="flex min-w-0 items-center gap-2">
          <span
            className={cn(
              "grid size-9 shrink-0 place-items-center rounded-md",
              fila.tom,
            )}
          >
            <Icone className="size-4" />
          </span>
          <div className="min-w-0">
            <h2 className="font-extrabold">{fila.titulo}</h2>
            <p className="truncate text-xs text-admin-muted-foreground">
              {fila.subtitulo}
            </p>
          </div>
        </div>
        <span className="grid size-7 place-items-center rounded-full bg-admin-card text-xs font-bold">
          {pedidos.length}
        </span>
      </header>

      <div className="mt-2 space-y-3">
        {pedidos.length === 0 ? (
          <div className="rounded-lg border border-dashed border-admin-border bg-admin-card">
            <EmptyState
              title="Fila livre"
              description="Nenhum pedido nesta etapa agora."
            />
          </div>
        ) : (
          pedidos.map((p) => {
            const acao = proximaAcao[p.status];
            return (
              <article
                key={p.id}
                className={cn(
                  "rounded-lg border bg-admin-card p-4 shadow-sm",
                  "border-admin-border",
                )}
              >
                <button
                  type="button"
                  className="block w-full text-left"
                  onClick={() => onAbrir(p)}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-xl font-extrabold">
                        #{p.id.slice(0, 8)}
                      </p>
                      <p className="mt-1 truncate font-bold">
                        {p.cliente_nome}
                      </p>
                    </div>
                    <span className="flex-none rounded-full bg-admin-muted px-2.5 py-1 text-xs font-bold text-admin-muted-foreground">
                      {formatarDecorrido(p.criado_em, agora)}
                    </span>
                  </div>
                  <div className="mt-4 flex items-start justify-between gap-3 border-y border-admin-border py-3 text-sm">
                    <span className="line-clamp-3 text-admin-muted-foreground">
                      {resumoItens(p)}
                    </span>
                    <b className="flex-none">{formatMoney(p.valor_total)}</b>
                  </div>
                  <p className="mt-3 flex items-center gap-2 text-xs font-semibold text-admin-muted-foreground">
                    <ReceiptText className="size-4" />
                    Retirada no balcão
                    {p.pagamento_metodo
                      ? ` · ${metodoLabel[p.pagamento_metodo] ?? p.pagamento_metodo}`
                      : ""}
                  </p>
                </button>

                <div
                  className={cn(
                    "mt-4 grid gap-2",
                    podeCancelar(p.status)
                      ? "grid-cols-[44px_44px_minmax(0,1fr)]"
                      : "grid-cols-[44px_minmax(0,1fr)]",
                  )}
                >
                  <Button
                    variant="outline"
                    size="icon"
                    className="size-11"
                    aria-label={`Imprimir pedido #${p.id.slice(0, 8)}`}
                    onClick={() => onImprimir(p)}
                  >
                    <Printer />
                  </Button>
                  {podeCancelar(p.status) && (
                    <Button
                      variant="outline"
                      size="icon"
                      className="size-11 text-admin-destructive"
                      aria-label={`Cancelar pedido #${p.id.slice(0, 8)}`}
                      onClick={() => onCancelar(p)}
                    >
                      <X />
                    </Button>
                  )}
                  {acao ? (
                    <Button className="h-11" onClick={() => onAvancar(p)}>
                      {acao.label}
                    </Button>
                  ) : (
                    <Button
                      variant="outline"
                      className="h-11"
                      onClick={() => onAbrir(p)}
                    >
                      Ver detalhes
                    </Button>
                  )}
                </div>
              </article>
            );
          })
        )}
      </div>
    </section>
  );
}

function Info({
  Icone,
  rotulo,
  valor,
}: {
  Icone: typeof UserRound;
  rotulo: string;
  valor: string;
}) {
  return (
    <div className="rounded-md border border-admin-border p-4">
      <Icone className="mb-3 size-5 text-admin-primary" />
      <p className="text-xs text-admin-muted-foreground">{rotulo}</p>
      <p className="mt-1 text-sm font-bold">{valor}</p>
    </div>
  );
}
