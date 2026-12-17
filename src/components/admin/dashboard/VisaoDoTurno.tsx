"use client";

// Topo do Dashboard: três indicadores e o bloco "Antes do pico" com a contagem rápida.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertTriangle, CheckCircle2, ChevronRight, CircleHelp, Clock3, PackageSearch, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/shadcn/button";
import { Panel } from "@/components/admin/mesaviva/shared";
import { useToast } from "@/components/ui/toast/toast-context";
import { cn } from "@/lib/cn";
import { aguardandoColeta, etapaDoPedido, itensDeAtencao } from "@/lib/pedidos/quadro";
import { avaliar, emRisco, faixasDisponiveis, minutoLocal, picoSugerido, rotuloFaixa, MIN_TURNOS, SEMANAS, type Estado, type ItemPico } from "@/lib/estoque/pico";
import type { DadosPico } from "@/lib/data/pico";
import type { ServicoContagem } from "@/lib/data/contagem-client";
import type { Disputa, PedidoAdmin } from "@/lib/types";
import { ContagemRapida } from "./ContagemRapida";

const ESTADOS: Record<Estado, { rotulo: string; icone: typeof Clock3; classe: string }> = {
  falta: { rotulo: "Falta provável", icone: TriangleAlert, classe: "bg-admin-destructive-soft text-admin-destructive" },
  pode_faltar: { rotulo: "Pode faltar", icone: AlertTriangle, classe: "bg-admin-warning-soft text-admin-warning-foreground" },
  insuficiente: { rotulo: "Histórico insuficiente", icone: CircleHelp, classe: "bg-admin-muted text-admin-muted-foreground" },
  suficiente: { rotulo: "Estoque suficiente", icone: CheckCircle2, classe: "bg-admin-muted text-admin-success" },
};

function comoFoiEstimado(i: ItemPico): string {
  if (!i.previsto) {
    const turnos = `${i.turnos} de ${MIN_TURNOS} turnos parecidos necessários`;
    return i.minimo !== null ? `${turnos} · estoque mínimo cadastrado: ${i.minimo} un.` : `${turnos} · sem estoque mínimo cadastrado`;
  }
  const partes = [`${i.turnos} turnos parecidos`];
  if (i.antesDaFaixa === null) partes.push("com o saldo de agora (não dá pra estimar o que sai antes da faixa)");
  else if (i.antesDaFaixa > 0) partes.push(`já descontadas ~${i.antesDaFaixa} un. que costumam sair antes da faixa`);
  if (i.reservado > 0) partes.push(`${i.reservado} un. reservadas fora da conta`);
  if (i.turnosSemControle > 0) partes.push(`cobertura parcial: ${i.turnosSemControle} de antes do controle de estoque`);
  return partes.join(" · ");
}

export function VisaoDoTurno({
  lojaSlug,
  pedidosIniciais,
  disputasIniciais,
  recarregar,
  dados,
  agoraInicial,
  contagem,
  demonstracao = false,
}: {
  lojaSlug: string;
  pedidosIniciais: PedidoAdmin[];
  disputasIniciais: Disputa[];
  /** busca pedidos e disputas de novo; ausente na demonstração */
  recarregar?: () => Promise<{ pedidos: PedidoAdmin[]; disputas: Disputa[] }>;
  dados: DadosPico;
  agoraInicial: number;
  contagem: ServicoContagem;
  demonstracao?: boolean;
}) {
  const base = `/l/${lojaSlug}/gestao`;
  const router = useRouter();
  const { mostrarToast } = useToast();
  const [recarregados, setRecarregados] = useState<{ pedidos: PedidoAdmin[]; disputas: Disputa[] } | null>(null);
  const pedidos = recarregados?.pedidos ?? pedidosIniciais;
  const disputas = recarregados?.disputas ?? disputasIniciais;
  const [agoraMs, setAgoraMs] = useState(agoraInicial);
  const [escolhida, setEscolhida] = useState<number | null>(null);
  const [soRisco, setSoRisco] = useState(false);
  const [contando, setContando] = useState<{ id: string; nome: string } | null>(null);
  const lista = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let ativo = true;
    let seq = 0;
    const atualizar = async () => {
      setAgoraMs(Date.now());
      if (!recarregar || document.visibilityState !== "visible") return;
      const meu = ++seq;
      try {
        const r = await recarregar();
        if (ativo && meu === seq) setRecarregados(r);
      } catch (e) {
        console.error(e);
      }
    };
    const t = window.setInterval(atualizar, 15_000);
    document.addEventListener("visibilitychange", atualizar);
    return () => {
      ativo = false;
      window.clearInterval(t);
      document.removeEventListener("visibilitychange", atualizar);
    };
  }, [recarregar]);

  const atencao = new Set(itensDeAtencao(pedidos, disputas, {}, agoraMs).map((a) => a.pedidoId)).size;
  const coleta = pedidos.filter(aguardandoColeta).length;
  const noBalcao = pedidos.filter((p) => etapaDoPedido(p) === "pronto" && !aguardandoColeta(p)).length;

  const agora = minutoLocal(agoraMs, dados.fuso);
  const faixas = useMemo(() => faixasDisponiveis(dados.horario, agora), [dados.horario, agora]);
  const sugerida = useMemo(() => picoSugerido(faixas, dados.pedidos, agora), [faixas, dados.pedidos, agora]);
  const faixa = faixas.find((f) => f.ini === escolhida) ?? sugerida ?? faixas[0] ?? null;
  const itens = useMemo(() => (faixa ? avaliar(dados.produtos, dados.pedidos, faixa, agora) : []), [dados, faixa, agora]);
  const risco = itens.filter(emRisco);
  const semEstimativa = !dados.disponivel || !itens.some((i) => i.previsto);
  const visiveis = soRisco ? risco : itens;

  const verRisco = useCallback(() => {
    setSoRisco(true);
    lista.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, []);

  const indicadores = [
    {
      titulo: "Pedidos em atenção",
      valor: String(atencao),
      nota: atencao ? "Ver em Pedidos" : "Nada agora",
      icone: AlertTriangle,
      cor: "text-admin-warning-foreground",
      href: `${base}/pedidos?foco=atencao`,
    },
    {
      titulo: "Prontos sem coleta",
      valor: String(coleta),
      nota: noBalcao ? `+${noBalcao} esperando o cliente` : "Entregas prontas",
      icone: Clock3,
      cor: "text-admin-primary",
      href: `${base}/pedidos?filtro=coleta`,
    },
    {
      titulo: "Itens em risco",
      valor: semEstimativa ? "–" : String(risco.length),
      nota: semEstimativa ? "Sem estimativa ainda" : faixa ? rotuloFaixa(faixa, agora) : "",
      icone: TriangleAlert,
      cor: "text-admin-destructive",
      href: null,
    },
  ];

  const cartao =
    "group flex min-h-28 min-w-0 flex-col justify-between rounded-2xl border border-admin-border bg-admin-card p-3 text-left shadow-[0_1px_2px_oklch(0.22_0.018_25/6%)] transition-colors hover:border-admin-primary/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-admin-ring sm:p-4";

  return (
    <section aria-label="Visão do turno" className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-xl font-extrabold">Visão do turno</h2>
        {demonstracao && <span className="rounded-md bg-admin-muted px-2 py-1 text-xs font-bold text-admin-muted-foreground">Demonstração</span>}
      </div>

      <div className="grid grid-cols-3 gap-2 sm:gap-3">
        {indicadores.map((k) => {
          const conteudo = (
            <>
              <span className="flex flex-col gap-1.5 sm:flex-row sm:items-center sm:gap-2">
                <k.icone className={cn("size-5 shrink-0 sm:size-6", k.cor)} aria-hidden />
                <span className="text-xs font-extrabold leading-tight sm:text-sm">{k.titulo}</span>
              </span>
              <span className="mt-2 flex items-end justify-between gap-1">
                <span className="text-3xl font-extrabold leading-none tabular-nums sm:text-4xl">{k.valor}</span>
                <ChevronRight className="size-5 shrink-0 text-admin-muted-foreground transition-transform group-hover:translate-x-0.5" aria-hidden />
              </span>
              <span className="mt-1.5 text-[11px] font-semibold leading-tight text-admin-muted-foreground sm:text-xs">{k.nota}</span>
            </>
          );
          return k.href ? (
            <Link key={k.titulo} href={k.href} className={cartao}>
              {conteudo}
            </Link>
          ) : (
            <button key={k.titulo} type="button" onClick={verRisco} className={cartao}>
              {conteudo}
            </button>
          );
        })}
      </div>

      <div className={cn("grid items-start gap-4", contando && "xl:grid-cols-[minmax(0,1fr)_20rem]")}>
        <Panel className="min-w-0 scroll-mt-20 p-4 sm:p-5">
          <div ref={lista} className="scroll-mt-24">
            <h3 className="text-lg font-extrabold">Antes do pico</h3>
            {!dados.disponivel ? (
              <p role="status" className="mt-3 text-sm text-admin-muted-foreground">
                O estoque não respondeu agora, então a estimativa e a contagem estão indisponíveis. O resto do painel continua funcionando.
              </p>
            ) : dados.produtos.length === 0 ? (
              <div className="mt-3 flex flex-col items-start gap-3 text-sm text-admin-muted-foreground">
                <p className="flex items-start gap-2">
                  <PackageSearch className="mt-0.5 size-5 shrink-0" /> Nenhum produto com controle de estoque. Ligue em Cardápio &gt; Editar &gt; Estoque e a lista aparece aqui.
                </p>
                <Button asChild variant="outline" className="h-11">
                  <Link href={`${base}/cardapio`}>Abrir o Cardápio</Link>
                </Button>
              </div>
            ) : !faixa ? (
              <p className="mt-3 text-sm text-admin-muted-foreground">Nenhuma faixa de funcionamento nos próximos 7 dias. Confira o horário da loja em Configurações.</p>
            ) : (
              <>
                <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-3">
                  <select
                    aria-label="Faixa de horário"
                    value={faixa.ini}
                    onChange={(e) => setEscolhida(Number(e.target.value))}
                    className="h-11 rounded-lg border border-admin-input bg-admin-card px-3 text-sm font-bold outline-none focus-visible:ring-2 focus-visible:ring-admin-ring sm:w-60"
                  >
                    {faixas.map((f) => (
                      <option key={f.ini} value={f.ini}>
                        {rotuloFaixa(f, agora)}
                        {sugerida?.ini === f.ini ? " · maior movimento" : ""}
                      </option>
                    ))}
                  </select>
                  <p className="text-xs text-admin-muted-foreground">
                    {sugerida
                      ? sugerida.ini === faixa.ini
                        ? "Próxima faixa de maior movimento, pelos pedidos pagos."
                        : "Faixa escolhida por você."
                      : "Ainda não há histórico pra apontar o horário de pico. Escolha a faixa."}
                  </p>
                </div>

                {soRisco && (
                  <p className="mt-3 flex flex-wrap items-center gap-x-3 text-sm font-bold">
                    Mostrando só itens em risco.
                    <button type="button" className="min-h-9 text-admin-primary underline" onClick={() => setSoRisco(false)}>
                      Ver todos
                    </button>
                  </p>
                )}

                {visiveis.length === 0 ? (
                  <p className="mt-4 text-sm text-admin-muted-foreground">{semEstimativa ? "Ainda não há histórico pra dizer o que está em risco." : "Nenhum item em risco nesta faixa."}</p>
                ) : (
                  <ul className="mt-3 divide-y divide-admin-border border-y border-admin-border">
                    {visiveis.map((i) => {
                      const e = ESTADOS[i.estado];
                      return (
                        <li key={i.id} className="grid grid-cols-2 gap-x-3 gap-y-2 py-3 md:grid-cols-[minmax(0,1.4fr)_5.5rem_6.5rem_auto] md:items-center">
                          <div className="col-span-2 min-w-0 md:col-span-1">
                            <p className="break-words font-extrabold">{i.nome}</p>
                            <span className={cn("mt-1 inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-xs font-extrabold", e.classe)}>
                              <e.icone className="size-3.5" aria-hidden /> {e.rotulo}
                            </span>
                          </div>
                          <p className="text-sm">
                            <span className="block text-[11px] font-bold text-admin-muted-foreground">Disponível</span>
                            <b className="tabular-nums">{i.disponivel} un.</b>
                          </p>
                          <p className="text-sm">
                            <span className="block text-[11px] font-bold text-admin-muted-foreground">Demanda prevista</span>
                            <b className="tabular-nums">{i.previsto ? (i.previsto.min === i.previsto.max ? `${i.previsto.min} un.` : `${i.previsto.min}–${i.previsto.max} un.`) : "–"}</b>
                          </p>
                          <Button variant="outline" className="col-span-2 h-11 md:col-span-1" onClick={() => setContando({ id: i.id, nome: i.nome })}>
                            Conferir saldo
                          </Button>
                          <p className="col-span-2 text-[11px] leading-snug text-admin-muted-foreground md:col-span-4">{comoFoiEstimado(i)}</p>
                        </li>
                      );
                    })}
                  </ul>
                )}

                <details className="mt-3 text-xs text-admin-muted-foreground">
                  <summary className="min-h-9 cursor-pointer py-2 font-bold">Como a estimativa é feita</summary>
                  <div className="space-y-1.5 pb-1">
                    <p>
                      Olhamos esta mesma faixa, no mesmo dia da semana, nas últimas {SEMANAS} semanas. Conta o dia em que a loja teve pedido, mesmo que o produto não tenha
                      vendido. Fica de fora o dia sem operação e o dia em que o produto estava zerado.
                    </p>
                    <p>A demanda prevista é a metade central desses turnos (do 1º ao 3º quartil). Com menos de {MIN_TURNOS} turnos, não mostramos número.</p>
                    <p>Não há histórico de produto pausado no cardápio nem de mudança de horário: um dia assim pode puxar a estimativa pra baixo.</p>
                    {!dados.horario && <p>A loja não tem horário cadastrado: as faixas vão das 10h à meia-noite.</p>}
                    {dados.semVinculo && <p>Cobertura parcial: há vendas do iFood ou de outro canal sem vínculo com o cardápio, fora desta conta.</p>}
                  </div>
                </details>
              </>
            )}
          </div>
        </Panel>

        {contando && (
          <ContagemRapida
            key={contando.id}
            produto={contando}
            servico={contagem}
            fuso={dados.fuso}
            onFechar={() => setContando(null)}
            onSalvo={() => {
              setContando(null);
              mostrarToast("Contagem salva");
              router.refresh();
            }}
          />
        )}
      </div>
    </section>
  );
}
