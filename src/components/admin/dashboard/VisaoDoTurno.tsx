"use client";

// Início: indicadores do turno e "Antes do pico" com a contagem rápida.
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertTriangle, Banknote, CheckCircle2, ChevronRight, CircleHelp, Clock3, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/shadcn/button";
import { COR_SITUACAO, Panel, type Situacao } from "@/components/admin/mesaviva/shared";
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
  vendasHoje,
  substituto,
  children,
  depois,
}: {
  vendasHoje: { valor: string; nota: string; href: string };
  substituto?: ReactNode;
  children?: ReactNode;
  depois?: ReactNode;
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
  // sem nenhum produto com estoque não há o que estimar: o bloco some
  const semProdutos = dados.disponivel && dados.produtos.length === 0;

  const verRisco = useCallback(() => {
    setSoRisco(true);
    lista.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, []);

  const indicadores: { titulo: string; valor: string; nota: string; icone: typeof Clock3; situacao?: Situacao; href: string | null }[] = [
    {
      titulo: "Pedidos em atenção",
      valor: String(atencao),
      nota: atencao ? "Ver em Pedidos" : "Nada agora",
      icone: AlertTriangle,
      situacao: atencao ? "erro" : undefined,
      href: `${base}/pedidos?foco=atencao`,
    },
    {
      titulo: "Prontos sem coleta",
      valor: String(coleta),
      nota: noBalcao ? `+${noBalcao} esperando o cliente` : "Entregas prontas",
      icone: Clock3,
      situacao: coleta ? "preparo" : undefined,
      href: `${base}/pedidos?filtro=coleta`,
    },
  ];
  if (!semProdutos) {
    indicadores.push({
      titulo: "Itens em risco",
      valor: semEstimativa ? "–" : String(risco.length),
      nota: semEstimativa ? "Sem estimativa ainda" : faixa ? rotuloFaixa(faixa, agora) : "",
      icone: TriangleAlert,
      situacao: !semEstimativa && risco.length ? "preparo" : undefined,
      href: null,
    });
  }

  indicadores.push({ titulo: "Vendas hoje", valor: vendasHoje.valor, nota: vendasHoje.nota, icone: Banknote, situacao: "pronto", href: vendasHoje.href });

  const cartao =
    "flex min-w-0 flex-col gap-2 rounded-mv border border-admin-border bg-admin-card p-3 text-left shadow-(--mv-sombra) hover:bg-admin-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-admin-ring sm:p-4";

  return (
    <section aria-label="Visão do turno" className="space-y-4">
      {substituto ?? (
        <>
          {demonstracao && <span className="inline-block rounded-md bg-admin-muted px-2 py-1 text-xs font-bold text-admin-muted-foreground">Demonstração</span>}
          <div className={cn("grid grid-cols-2 gap-2 sm:gap-4", indicadores.length === 4 ? "xl:grid-cols-4" : "lg:grid-cols-3")}>
            {indicadores.map((k, n) => {
              const cor = k.situacao && COR_SITUACAO[k.situacao];
              // com três cartões, o último ocupa a linha inteira no celular
              const classe = cn(cartao, indicadores.length === 3 && n === 2 && "col-span-2 lg:col-span-1");
              const conteudo = (
                <>
                  <span className="flex items-center gap-2">
                    <k.icone className={cn("size-4 shrink-0", cor ?? "text-admin-muted-foreground")} aria-hidden />
                    <span className="text-xs font-bold leading-tight text-admin-muted-foreground sm:text-[13px]">{k.titulo}</span>
                  </span>
                  <span className="flex items-end justify-between gap-1">
                    <span className={cn("min-w-0 break-words text-2xl font-extrabold leading-none tabular-nums sm:text-[1.7rem]", cor)}>{k.valor}</span>
                    <ChevronRight className="size-4 shrink-0 text-admin-muted-foreground" aria-hidden />
                  </span>
                  <span className="text-xs leading-tight text-admin-muted-foreground">{k.nota}</span>
                </>
              );
              return k.href ? (
                <Link key={k.titulo} href={k.href} className={classe}>
                  {conteudo}
                </Link>
              ) : (
                <button key={k.titulo} type="button" onClick={verRisco} className={classe}>
                  {conteudo}
                </button>
              );
            })}
          </div>
        </>
      )}

      <div className={cn("grid items-start gap-4", !semProdutos && "xl:grid-cols-2")}>
        {children}

      {!semProdutos && (
      <div className="grid min-w-0 gap-4">
        <Panel className="min-w-0 scroll-mt-20 p-4 sm:p-5">
          <div ref={lista} className="scroll-mt-24">
            <h3 className="text-lg font-extrabold">Antes do pico</h3>
            {!dados.disponivel ? (
              <p role="status" className="mt-3 text-sm text-admin-muted-foreground">
                O estoque não respondeu agora, então a estimativa e a contagem estão indisponíveis. O resto do painel continua funcionando.
              </p>
            ) : !faixa ? (
              <p className="mt-3 text-sm text-admin-muted-foreground">Nenhuma faixa de funcionamento nos próximos 7 dias. Confira o horário da loja em Configurações.</p>
            ) : (
              <>
                <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-3">
                  <select
                    aria-label="Faixa de horário"
                    value={faixa.ini}
                    onChange={(e) => setEscolhida(Number(e.target.value))}
                    className="h-11 rounded-lg border border-admin-input bg-admin-card px-3 text-sm font-bold outline-none focus-visible:ring-2 focus-visible:ring-admin-ring sm:w-72"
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
                        <li key={i.id} className="grid grid-cols-2 gap-x-3 gap-y-2 py-3 lg:grid-cols-[minmax(0,1.4fr)_5.5rem_6.5rem_auto] lg:items-center">
                          <div className="col-span-2 min-w-0 lg:col-span-1">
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
                          <Button variant="outline" className="col-span-2 h-11 lg:col-span-1" onClick={() => setContando({ id: i.id, nome: i.nome })}>
                            Conferir saldo
                          </Button>
                          <p className="col-span-2 text-[11px] leading-snug text-admin-muted-foreground lg:col-span-4">{comoFoiEstimado(i)}</p>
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
      )}
      </div>

      {depois}
    </section>
  );
}
