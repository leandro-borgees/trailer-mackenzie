"use client";

// Quadro de Pedidos: Novos, Em preparo, Prontos e Em entrega na mesma tela. Dado real via
// AdminPedidosSupabase (realtime) ou mock via AdminPedidosMock. Regras de etapa, ordem, busca e
// "Precisa de atenção" ficam em src/lib/pedidos/quadro.ts. Concluídos e cancelados saem da fila,
// aparecem na busca e na aba "Histórico". O detalhe abre em painel lateral.
import { codigoPedido } from "@/lib/pedidos/codigo";
import { useEffect, useMemo, useRef, useState } from "react";
import { useParams, useSearchParams } from "next/navigation";
import { AlertTriangle, Bike, Clock, Loader2, Maximize2, Minimize2, Printer, RotateCw, ShoppingBag, WifiOff, X } from "lucide-react";
import { Button } from "@/components/ui/shadcn/button";
import { Switch } from "@/components/ui/shadcn/switch";
import { imprimirComanda } from "@/lib/impressao/comanda";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/shadcn/dialog";
import { AppShell } from "@/components/admin/mesaviva/app-shell";
import { AvisoEstoquePedidos } from "@/components/admin/estoque/AvisoEstoquePedidos";
import { OrigemBadge } from "@/components/admin/mesaviva/origem-badge";
import { COR_SITUACAO, FUNDO_SITUACAO, PageHeader, SearchBox, type Situacao } from "@/components/admin/mesaviva/shared";
import { useGestao } from "@/components/admin/mesaviva/gestao-context";
import { formatHora, formatMoney, formatNomeItemPedido } from "@/lib/format";
import { cn } from "@/lib/cn";
import { nomeOrigem, origemExibida } from "@/lib/integracoes/origens";
import { NOME_CONTA_NAO_IDENTIFICADA, opcoesFiltroConta, pedidoPassaNoFiltroConta, rotuloDaOrigem, type ContaParaNome } from "@/lib/integracoes/nomes";
import type { Disputa, PedidoAdmin, StatusPedido } from "@/lib/types";
import { EstadoRastreioLinha, RastreioBotoes, usePosicoes } from "./RastreioBotoes";
import { DetalheExpedicao, type DefinirResponsavel } from "./Expedicao";
import { EntregaIfood } from "./EntregaIfood";
import { EntregaIfoodPlataforma } from "./EntregaIfoodPlataforma";
import { modalidade, responsavelDoPedido, rotuloModalidade, situacaoPronto } from "@/lib/pedidos/expedicao";
import { DetalhePedidoCorpo, formatarDecorrido, painelLateral, SeloStatus, situacaoDoPedido } from "./pedido-comum";
import { ehEntregaPropria, rotuloStatusPedido, temEtapaDeEntrega } from "@/lib/entrega/pedido";
import { combinaBusca, etapaDoPedido, aguardandoColeta, itensDeAtencao, lembreteEmbalagem, ordenarEtapa, type Etapa } from "@/lib/pedidos/quadro";
import { motivosPara } from "@/lib/99food/motivos";
import { buscarMotivosCancelamentoIfood, type MotivoCancelamentoIfood } from "@/lib/data/pedidos-actions";
import { cancelarEntregaDoIfood, motivosCancelarEntregaIfood } from "@/lib/data/integracoes-actions";
import { entregaIfoodPodeCancelar } from "@/lib/ifood/shipping-tipos";

type Coluna = Etapa;

/** Ação em andamento (ou que falhou) num pedido. */
export type OperacaoPedido = { estado: "enviando" } | { estado: "falhou"; erro: string; repetir: () => void };

const emPreparoStatus: StatusPedido[] = ["em_preparo", "recebido"];
// Só dá pra cancelar antes de ficar pronto. A 99Food também aceita cancelar pedido pronto, ainda não encerrado.
const podeCancelar = (p: PedidoAdmin) => emPreparoStatus.includes(p.status) || (p.origem === "99food" && p.status === "finalizado");

const COLUNAS: { id: Coluna; titulo: string; situacao: Situacao; vazio: string }[] = [
  { id: "novos", titulo: "Novos", situacao: "pendente", vazio: "Pedidos pagos já chegam confirmados, direto em Em preparo." },
  { id: "preparo", titulo: "Em preparo", situacao: "preparo", vazio: "Fila livre. Avisamos com som quando chegar pedido." },
  { id: "pronto", titulo: "Prontos", situacao: "pronto", vazio: "Nada esperando no balcão." },
  { id: "entrega", titulo: "Em entrega", situacao: "entrega", vazio: "Nenhuma entrega na rua." },
];

const GRADE: Record<number, string> = { 2: "lg:grid-cols-2", 3: "lg:grid-cols-3", 4: "lg:grid-cols-4" };

/** "Novo" = ainda não aberto neste aparelho. Só visual: não aceita nem muda o pedido. */
function useNaoVistos(lojaSlug: string, pedidos: PedidoAdmin[]) {
  const chave = `trailler:pedidos-vistos:${lojaSlug}`;
  const [vistos, setVistos] = useState<Set<string> | null>(null);

  useEffect(() => {
    let inicial: string[];
    try {
      const bruto = localStorage.getItem(chave);
      // primeira vez neste aparelho: o que já está na tela não vira "Novo".
      inicial = bruto ? (JSON.parse(bruto) as string[]) : pedidos.filter((p) => etapaDoPedido(p)).map((p) => p.id);
      if (!bruto) localStorage.setItem(chave, JSON.stringify(inicial));
    } catch {
      inicial = pedidos.map((p) => p.id);
    }
    // eslint-disable-next-line react-hooks/set-state-in-effect -- localStorage só existe depois de montar
    setVistos(new Set(inicial));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- semente lida uma vez por loja
  }, [chave]);

  function marcar(id: string) {
    if (!vistos || vistos.has(id)) return;
    const ativos = new Set(pedidos.filter((p) => etapaDoPedido(p)).map((p) => p.id));
    const proximo = new Set([...vistos].filter((v) => ativos.has(v)));
    proximo.add(id);
    setVistos(proximo);
    try {
      localStorage.setItem(chave, JSON.stringify([...proximo]));
    } catch {
      // sem persistência: o "Novo" volta ao recarregar.
    }
  }

  return { naoVisto: (id: string) => !!vistos && !vistos.has(id), marcar };
}

const minutos = (ms: number) => Math.max(0, Math.round(ms / 60_000));

/** Cronômetro de preparo: tempo decorrido contra a previsão de "pronto" do pedido. */
function estadoSla(p: PedidoAdmin, agora: number) {
  const prazo = p.origem_dados?.agendado_para || p.pronto_estimado_em;
  if (!prazo) return null;
  const inicio = new Date(p.criado_em).getTime();
  const fim = new Date(prazo).getTime();
  const total = Math.max(fim - inicio, 60_000);
  const decorrido = agora - inicio;
  const razao = decorrido / total;
  if (agora > fim) return { tom: "atrasado" as const, texto: `Atrasado ${Math.max(minutos(agora - fim), 1)} min`, razao: 1 };
  return { tom: razao > 0.7 ? ("atencao" as const) : ("ok" as const), texto: `${Math.max(minutos(fim - agora), 1)} min restantes`, razao };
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
  onDefinirResponsavel,
  operacoes = {},
  desconectado = false,
  atalho = null,
  disputas = [],
  onResponderDisputa,
  contas = [],
  entregaIfood = false,
}: {
  nomeLoja: string;
  pedidos: PedidoAdmin[];
  onAvancar: (pedidoId: string, novoStatus: StatusPedido, motivoCancelamento?: string) => void;
  // andamento da entrega própria: saiu pra entrega / entregue (sem ele os botões de entrega não aparecem)
  onEntrega?: (pedidoId: string, novo: "a_caminho" | "entregue") => void;
  onDefinirResponsavel?: DefinirResponsavel;
  operacoes?: Record<string, OperacaoPedido>;
  // o tempo real caiu: a fila pode estar desatualizada
  desconectado?: boolean;
  // atalho vindo dos indicadores do Dashboard
  atalho?: "atencao" | "coleta" | "expedicao" | null;
  // pedidos de cancelamento do cliente (iFood) esperando resposta da loja
  disputas?: Disputa[];
  onResponderDisputa?: (disputaId: string, acao: "aceitar" | "recusar", motivo?: string) => void | Promise<void>;
  // contas (lojas do iFood/99Food) da loja: o nome da conta aparece no selo quando o canal tem 2+ contas ativas
  contas?: ContaParaNome[];
  /** Shipping do iFood liberado e conta conectada: mostra "Chamar entregador iFood" nos pedidos de entrega do site */
  entregaIfood?: boolean;
}) {
  const { lojaSlug } = useParams<{ lojaSlug: string }>();
  // Busca, filtros e pedido aberto ficam na URL (history nativo, sem ir ao servidor): voltar do
  // WhatsApp ou usar o "voltar" do celular não perde o que estava na tela.
  const params = useSearchParams();
  const busca = params.get("q") ?? "";
  const origemFiltro = params.get("canal") ?? "todas";
  // filtro por CONTA: compara o id da conexão, nunca o texto do nome
  const contaFiltro = params.get("conta") ?? "";
  const filtro = params.get("filtro");
  const abertoId = params.get("pedido");
  function naUrl(mudancas: Record<string, string | null>, novaEntrada = false) {
    const p = new URLSearchParams(window.location.search);
    for (const [k, v] of Object.entries(mudancas)) {
      if (v) p.set(k, v);
      else p.delete(k);
    }
    const url = p.size ? `?${p}` : window.location.pathname;
    if (novaEntrada) window.history.pushState(null, "", url);
    else window.history.replaceState(null, "", url);
  }
  const setBusca = (v: string) => naUrl({ q: v });
  const setOrigemFiltro = (v: string) => naUrl({ canal: v === "todas" ? null : v });
  const setContaFiltro = (v: string) => naUrl({ conta: v || null });
  const detalheEmpilhado = useRef(false);
  function fecharDetalhe() {
    if (detalheEmpilhado.current) {
      detalheEmpilhado.current = false;
      window.history.back();
    } else naUrl({ pedido: null });
  }
  const [cancelando, setCancelando] = useState<PedidoAdmin | null>(null);
  const [motivosIfood, setMotivosIfood] = useState<MotivoCancelamentoIfood[] | null>(null);
  const [motivoEscolhido, setMotivoEscolhido] = useState("");
  const [erroMotivos, setErroMotivos] = useState<string | null>(null);
  const [recusando, setRecusando] = useState<Disputa | null>(null);
  const [motivoRecusa, setMotivoRecusa] = useState("");
  const [respondendo, setRespondendo] = useState(false);
  const [agora, setAgora] = useState(() => Date.now());
  const [balcao, setBalcao] = useState(false);
  const soColeta = filtro === "coleta";
  const expedicao = filtro === "expedicao" || soColeta;
  const [abaEscolhida, setAbaMobile] = useState<Coluna>(atalho === "coleta" || atalho === "expedicao" ? "pronto" : "preparo");
  // "Novos" só existe quando há pedido esperando aceite (pago já entra em preparo)
  const temNovos = pedidos.some((p) => etapaDoPedido(p) === "novos");
  const colunasVisiveis = COLUNAS.filter((c) => (expedicao ? c.id === "pronto" || c.id === "entrega" : c.id !== "novos" || temNovos));
  const gestao = useGestao();
  const abaMobile = colunasVisiveis.some((c) => c.id === abaEscolhida) ? abaEscolhida : "pronto";
  const secaoAtencao = useRef<HTMLElement>(null);
  useEffect(() => {
    if (atalho === "atencao") secaoAtencao.current?.scrollIntoView({ block: "center" });
  }, [atalho]);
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

  const { naoVisto, marcar } = useNaoVistos(lojaSlug, pedidos);
  function abrir(id: string) {
    detalheEmpilhado.current = !abertoId;
    naUrl({ pedido: id }, !abertoId);
    marcar(id);
  }
  const posicoes = usePosicoes(pedidos.filter((p) => etapaDoPedido(p) === "entrega" && ehEntregaPropria(p)).map((p) => p.id));

  const origensPresentes = useMemo(() => [...new Set(pedidos.map(origemExibida))].sort(), [pedidos]);

  // o nome da conta é decidido com TODAS as contas da loja, antes de qualquer filtro
  const nomeDaConta = useMemo(() => (p: PedidoAdmin) => rotuloDaOrigem(p, contas)?.conta ?? null, [contas]);
  const opcoesConta = useMemo(
    () => opcoesFiltroConta(contas, new Set(pedidos.map((p) => p.integracao_id).filter((id): id is string => !!id))),
    [contas, pedidos],
  );

  const doCanal = useMemo(
    () =>
      pedidos.filter(
        (p) => (origemFiltro === "todas" || origemExibida(p) === origemFiltro) && pedidoPassaNoFiltroConta(p, contaFiltro),
      ),
    [pedidos, origemFiltro, contaFiltro],
  );
  // busca por código OU pelo nome da conta (dois pedidos com o mesmo código em contas diferentes aparecem separados)
  const combina = useMemo(
    () => (p: PedidoAdmin, q: string) => {
      if (combinaBusca(p, q)) return true;
      const conta = nomeDaConta(p)?.toLowerCase();
      return !!conta && !!q.trim() && conta.includes(q.trim().toLowerCase());
    },
    [nomeDaConta],
  );
  const colunas = useMemo(() => {
    const grupos: Record<Coluna, PedidoAdmin[]> = { novos: [], preparo: [], pronto: [], entrega: [] };
    for (const p of doCanal) {
      const col = etapaDoPedido(p);
      if (col && combina(p, busca) && (!soColeta || (aguardandoColeta(p)))) grupos[col].push(p);
    }
    for (const c of Object.keys(grupos) as Coluna[]) grupos[c] = ordenarEtapa(grupos[c], disputas);
    return grupos;
  }, [doCanal, busca, disputas, soColeta, combina]);

  // Resultado da busca junta fila e histórico: o mesmo código pode existir em dois canais.
  const resultados = useMemo(
    () => (busca.trim() ? doCanal.filter((p) => combina(p, busca)).slice(0, 20) : []),
    [doCanal, busca, combina],
  );

  const falhas = useMemo(() => {
    const m: Record<string, string> = {};
    for (const [id, op] of Object.entries(operacoes)) if (op.estado === "falhou") m[id] = op.erro;
    return m;
  }, [operacoes]);
  const atencao = itensDeAtencao(pedidos, disputas, falhas, agora);

  const aberto = abertoId ? pedidos.find((p) => p.id === abertoId) : undefined;
  const pedidosPorCliente = useMemo(() => {
    const m = new Map<string, number>();
    pedidos.filter((p) => p.status !== "cancelado" && p.cliente_id).forEach((p) => m.set(p.cliente_id!, (m.get(p.cliente_id!) ?? 0) + 1));
    return m;
  }, [pedidos]);

  // Pedido do iFood: o iFood diz quais motivos aceita pra cada pedido e o lojista escolhe um.
  const cancelandoIfood = cancelando?.origem === "ifood" || cancelando?.origem === "99food";
  // Pedido do SITE com entregador do iFood chamado: cancelar o pedido tem que cancelar a corrida (senão o iFood segue procurando e cobrando).
  const cancelandoEntrega = cancelando?.origem === "proprio" && entregaIfoodPodeCancelar(cancelando.entrega_dados?.ifood);
  const [cancelandoOcupado, setCancelandoOcupado] = useState(false);
  const pedidoDosMotivos = useRef<string | null>(null);
  function abrirCancelamento(p: PedidoAdmin) {
    setCancelando(p);
    setMotivosIfood(null);
    setMotivoEscolhido("");
    setErroMotivos(null);
    pedidoDosMotivos.current = p.id;
    if (p.origem === "99food") {
      setMotivosIfood(motivosPara(p.origem_dados?.tipo === "entrega" && p.origem_dados?.entregue_por === "MERCHANT"));
      return;
    }
    if (p.origem === "proprio" && entregaIfoodPodeCancelar(p.entrega_dados?.ifood)) {
      motivosCancelarEntregaIfood(p.id)
        .then((r) => pedidoDosMotivos.current === p.id && setMotivosIfood(r.motivos))
        .catch((e) => pedidoDosMotivos.current === p.id && setErroMotivos(e instanceof Error ? e.message : "Não foi possível buscar os motivos no iFood."));
      return;
    }
    if (p.origem !== "ifood") return;
    buscarMotivosCancelamentoIfood(p.id)
      .then((m) => pedidoDosMotivos.current === p.id && setMotivosIfood(m))
      .catch((e) => pedidoDosMotivos.current === p.id && setErroMotivos(e instanceof Error ? e.message : "Não foi possível buscar os motivos no iFood."));
  }

  async function confirmarCancelamento() {
    if (!cancelando) return;
    if (cancelandoEntrega && motivosIfood?.length) {
      // cancela a corrida no iFood ANTES; se o iFood recusar, o pedido NÃO é cancelado e o lojista vê o motivo
      setCancelandoOcupado(true);
      setErroMotivos(null);
      try {
        await cancelarEntregaDoIfood(cancelando.id, motivoEscolhido);
      } catch (e) {
        setErroMotivos(e instanceof Error ? e.message : "O iFood não aceitou cancelar a entrega.");
        setCancelandoOcupado(false);
        return;
      }
      setCancelandoOcupado(false);
    }
    onAvancar(cancelando.id, "cancelado", cancelandoIfood ? motivoEscolhido : undefined);
    setCancelando(null);
  }

  /** Próximo passo do pedido, conforme a etapa e o canal (null = nada a fazer aqui). */
  function proximoPasso(p: PedidoAdmin): { rotulo: string; executar: () => void } | null {
    switch (etapaDoPedido(p)) {
      case "novos":
        return { rotulo: "Aceitar pedido", executar: () => onAvancar(p.id, "em_preparo") };
      case "preparo":
        return { rotulo: "Marcar como pronto", executar: () => onAvancar(p.id, "finalizado") };
      case "pronto":
        if (p.origem === "99food" && p.origem_dados?.tipo === "entrega") {
          // entrega da 99: conclui sozinho quando ela avisar; não há o que tocar aqui.
          if (p.origem_dados.entregue_por !== "MERCHANT") return null;
          return { rotulo: "Marcar como entregue", executar: () => onAvancar(p.id, "retirado") };
        }
        // entregador do iFood: quem registra a saída e conclui é o iFood; concluir aqui fecharia o pedido só do nosso lado.
        if (p.origem === "ifood" && modalidade(p) === "marketplace") return null;
        if (temEtapaDeEntrega(p)) {
          return onEntrega ? { rotulo: "Registrar saída", executar: () => onEntrega(p.id, "a_caminho") } : null;
        }
        return {
          rotulo: ehEntrega(p) ? "Confirmar coleta" : "Confirmar retirada",
          executar: () => onAvancar(p.id, "retirado"),
        };
      case "entrega":
        // na rua com o entregador do canal: quem conclui é o canal
        if (modalidade(p) === "marketplace") return null;
        return onEntrega ? { rotulo: "Marcar como entregue", executar: () => onEntrega(p.id, "entregue") } : null;
      default:
        return null;
    }
  }

  const enviando = (p: PedidoAdmin) => operacoes[p.id]?.estado === "enviando";

  function avisoOperacao(p: PedidoAdmin) {
    const op = operacoes[p.id];
    if (op?.estado !== "falhou") return null;
    return (
      <div role="alert" className="space-y-2 rounded-lg bg-admin-destructive-soft p-2.5 text-xs text-admin-destructive">
        <p className="flex items-start gap-1.5 font-bold">
          <AlertTriangle className="mt-0.5 size-3.5 shrink-0" /> {op.erro}
        </p>
        <Button variant="outline" size="sm" onClick={op.repetir}>
          <RotateCw /> Tentar de novo
        </Button>
      </div>
    );
  }

  function botaoPasso(p: PedidoAdmin, className: string) {
    const passo = proximoPasso(p);
    if (!passo || operacoes[p.id]?.estado === "falhou") return null;
    return (
      <Button className={cn("font-extrabold", className)} disabled={enviando(p)} onClick={passo.executar}>
        {enviando(p) ? (
          <>
            <Loader2 className="animate-spin" /> Enviando…
          </>
        ) : (
          passo.rotulo
        )}
      </Button>
    );
  }

  const atrasados = atencao.filter((a) => a.tipo === "atrasado").length;
  const algumDialogo = !!aberto || !!cancelando || !!recusando;

  // F alterna o Modo Balcão, Esc sai; N avança o pedido aberto
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const alvo = e.target as HTMLElement;
      if (["INPUT", "TEXTAREA", "SELECT"].includes(alvo.tagName) || e.metaKey || e.ctrlKey || e.altKey) return;
      const tecla = e.key.toLowerCase();
      if (tecla === "n" && aberto && !e.repeat && !operacoes[aberto.id] && !cancelando && !recusando) {
        const passo = proximoPasso(aberto);
        if (passo) {
          passo.executar();
          fecharDetalhe();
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
    const disputa = disputaDoPedido(p);
    const sla = col === "preparo" ? estadoSla(p, agora) : null;
    const atrasado = sla?.tom === "atrasado";
    const novo = (col === "novos" || col === "preparo") && naoVisto(p.id);
    const situacao = COLUNAS.find((c) => c.id === col)!.situacao;
    const lembrete = col === "pronto" ? lembreteEmbalagem(p) : null;
    return (
      <article
        key={p.id}
        className={cn(
          "overflow-hidden rounded-xl border bg-admin-card text-admin-foreground",
          disputa || atrasado ? "border-sit-erro" : novo ? "border-admin-foreground" : "border-admin-border",
        )}
      >
        <button type="button" onClick={() => abrir(p.id)} className="block w-full p-3 text-left">
          <div className="flex flex-wrap items-start justify-between gap-x-2 gap-y-1">
            <span className={cn("min-w-0 break-all font-extrabold tabular-nums leading-tight", grande ? "text-3xl" : "text-2xl", COR_SITUACAO[atrasado ? "erro" : situacao])}>
              #{p.origem && p.origem !== "proprio" && p.origem_codigo ? p.origem_codigo : p.id.slice(0, 8)}
            </span>
            {sla ? (
              <span
                className={cn(
                  "inline-flex items-center gap-1 rounded-full px-2 py-1 text-xs font-extrabold",
                  atrasado ? FUNDO_SITUACAO.erro : sla.tom === "atencao" ? FUNDO_SITUACAO.preparo : COR_SITUACAO.preparo,
                )}
              >
                {atrasado ? <AlertTriangle className="size-3.5" /> : <Clock className="size-3.5" />}
                {!atrasado && p.origem_dados?.agendado_para ? `Agendado ${formatHora(p.origem_dados.agendado_para)}` : sla.texto}
              </span>
            ) : col === "pronto" ? (
              p.pronto_em && (
                <span className={cn("inline-flex items-center gap-1 py-1 text-xs font-extrabold", COR_SITUACAO.pronto)}>
                  <Clock className="size-3.5" /> Pronto {formatarDecorrido(p.pronto_em, agora)}
                </span>
              )
            ) : col === "entrega" ? null : (
              <span className={cn("inline-flex items-center gap-1 py-1 text-xs font-extrabold", COR_SITUACAO[situacao])}>
                <Clock className="size-3.5" /> Chegou {formatarDecorrido(p.criado_em, agora)}
              </span>
            )}
          </div>
          <p className={cn("break-words font-extrabold", grande ? "text-lg" : "text-base")}>{p.cliente_nome}</p>
          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 border-b border-admin-border pb-2 text-xs font-bold text-admin-muted-foreground">
            <OrigemBadge origem={origemExibida(p)} conta={nomeDaConta(p)} altura={grande ? 24 : 20} />
            <span className="inline-flex items-center gap-1">
              {ehEntrega(p) ? <Bike className="size-4" /> : <ShoppingBag className="size-4" />}
              {col === "pronto" || col === "entrega" ? rotuloModalidade(p) : ehEntrega(p) ? "Entrega" : "Retirada"}
            </span>
            {novo && <span className="rounded-full bg-lilas px-2 py-0.5 font-extrabold text-lilas-texto">Novo</span>}
            {p.sem_cobertura && (
              <span title={`Saldo negativo: ${p.sem_cobertura.join(", ")}`} className={cn("rounded-full px-2 py-0.5 font-extrabold", FUNDO_SITUACAO.erro)}>Sem cobertura</span>
            )}
            {p.estoque_pendente && (
              <span title={`Itens sem vínculo de estoque: ${p.estoque_pendente.join(", ")}`} className={cn("rounded-full px-2 py-0.5 font-extrabold", FUNDO_SITUACAO.pendente)}>Estoque pendente</span>
            )}
          </div>
          <div className="pt-2">
          {disputa && (
            <p className="mb-2 flex items-center gap-1 rounded bg-sit-erro-suave px-2 py-1 text-xs font-extrabold text-sit-erro">
              <AlertTriangle className="size-3.5 shrink-0" /> Cliente pediu cancelar · {formatarRestante(disputa.expira_em, agora)}
            </p>
          )}

          {col === "pronto" && (
            <p className={cn("mb-2 w-fit rounded-md px-2 py-1 text-xs font-extrabold", FUNDO_SITUACAO.pronto)}>
              {situacaoPronto(p)}
              {modalidade(p) === "propria" && responsavelDoPedido(p) ? ` · ${responsavelDoPedido(p)}` : ""}
            </p>
          )}
          {col === "entrega" && (
            <div className="mb-2 space-y-1">
              <p className={cn("text-sm font-extrabold", COR_SITUACAO.entrega)}>
                Saiu para entrega{p.saiu_em ? ` ${formatarDecorrido(p.saiu_em, agora)}` : ""}
              </p>
              <p className="text-xs font-bold text-admin-muted-foreground">
                {modalidade(p) === "marketplace" ? "Com o entregador do canal, que conclui o pedido" : responsavelDoPedido(p) ? `Com ${responsavelDoPedido(p)}` : "Entregador não identificado"}
              </p>
              {ehEntregaPropria(p) && posicoes && <EstadoRastreioLinha atualizadoEm={posicoes[p.id] ?? null} agora={agora} />}
            </div>
          )}

          {col === "preparo" || col === "novos" ? (
            <ul className={cn("space-y-1.5", grande ? "text-base" : "text-sm")}>
              {p.itens.map((i) => (
                <li key={i.id} className="break-words">
                  <b>{i.quantidade} ×</b> <span className="font-semibold">{formatNomeItemPedido(i.nome_produto_no_momento, i.tamanho_nome)}</span>
                  {i.opcoes?.map((o, idx) => (
                    <span key={idx} className="block pl-6 text-xs text-admin-muted-foreground">
                      + {o.quantidade > 1 ? `${o.quantidade}x ` : ""}
                      {o.nome}
                    </span>
                  ))}
                  {i.observacoes && (
                    <span className="ml-6 mt-0.5 block w-fit rounded-md bg-sit-pendente-suave px-2 py-0.5 text-xs font-semibold text-sit-pendente">
                      {i.observacoes}
                    </span>
                  )}
                </li>
              ))}
              {p.origem_dados?.observacoes && (
                <li className="flex items-start gap-1.5 rounded-md bg-sit-pendente-suave px-2 py-1 text-xs font-semibold text-sit-pendente">
                  <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
                  <span className="min-w-0 break-words">{p.origem_dados.observacoes}</span>
                </li>
              )}
            </ul>
          ) : (
            <p className={cn("line-clamp-3 break-words", grande ? "text-base" : "text-sm")}>
              {p.itens.map((i) => `${i.quantidade} × ${formatNomeItemPedido(i.nome_produto_no_momento, i.tamanho_nome)}`).join(" · ")}
            </p>
          )}

          {lembrete && (
            <p className="mt-2 flex items-center gap-1.5 rounded-md bg-sit-pendente-suave px-2 py-1 text-xs font-extrabold text-sit-pendente">
              <ShoppingBag className="size-3.5 shrink-0" /> {lembrete}
            </p>
          )}
          {col === "pronto" && p.origem_dados?.codigo_coleta && (
            <p className="mt-2 text-xs font-extrabold">Código de coleta: {p.origem_dados.codigo_coleta}</p>
          )}
          </div>
          <p className="mt-2 flex items-baseline justify-between text-xs font-bold text-admin-muted-foreground">
            Total <span className="text-base font-extrabold tabular-nums text-admin-foreground">{formatMoney(p.valor_total)}</span>
          </p>
        </button>
        {col === "entrega" && onEntrega && ehEntregaPropria(p) && <RastreioBotoes pedido={p} grande={grande} />}
        {(proximoPasso(p) || operacoes[p.id]) && (
          <div className="space-y-2 px-3 pb-3">
            {avisoOperacao(p)}
            {botaoPasso(p, cn("w-full", grande ? "h-14 text-base" : "h-11"))}
          </div>
        )}
      </article>
    );
  }

  function quadro(grande?: boolean) {
    return (
      <div>
        <div className="grid auto-cols-fr grid-flow-col gap-1.5 lg:hidden" role="tablist" aria-label="Etapas do pedido">
          {colunasVisiveis.map((col) => (
            <button
              key={col.id}
              type="button"
              role="tab"
              aria-selected={abaMobile === col.id}
              className={cn(
                "flex min-h-14 min-w-0 flex-col items-center justify-center gap-0.5 rounded-xl border-2 px-1 py-1 text-xs font-extrabold",
                COR_SITUACAO[col.situacao],
                abaMobile === col.id ? "border-admin-foreground bg-admin-card" : "border-transparent bg-admin-muted",
              )}
              onClick={() => setAbaMobile(col.id)}
            >
              <span className="rounded-full bg-admin-card px-2 text-base tabular-nums">{colunas[col.id].length}</span>
              {col.titulo}
            </button>
          ))}
        </div>
        <div className={cn("mt-3 grid grid-cols-1 gap-3 lg:mt-0", GRADE[colunasVisiveis.length])}>
          {colunasVisiveis.map((col) => {
            const lista = colunas[col.id];
            return (
              <section
                key={col.id}
                aria-label={col.titulo}
                className={cn("min-w-0 flex-col lg:rounded-2xl lg:bg-admin-muted lg:p-2", abaMobile !== col.id ? "hidden lg:flex" : "flex")}
              >
                <header className="mb-2 hidden items-center justify-between gap-2 rounded-xl bg-admin-card py-1.5 pl-3 pr-1.5 lg:flex">
                  <h2 className={cn("min-w-0 truncate font-extrabold", grande ? "text-xl" : "text-base", COR_SITUACAO[col.situacao])}>{col.titulo}</h2>
                  <span className={cn("grid h-8 min-w-8 place-items-center rounded-full border border-admin-border bg-admin-card px-2 text-sm font-extrabold tabular-nums", COR_SITUACAO[col.situacao])}>
                    {lista.length}
                  </span>
                </header>
                <div className={cn("min-h-24 flex-1 space-y-2.5", !grande && "lg:max-h-[68vh] lg:overflow-y-auto")}>
                  {lista.length === 0 ? (
                    <p className="rounded-xl border border-dashed border-admin-border bg-admin-card px-3 py-6 text-center text-xs text-admin-muted-foreground">
                      {busca.trim() || origemFiltro !== "todas" || contaFiltro ? "Nenhum pedido com esse filtro." : col.vazio}
                    </p>
                  ) : (
                    lista.map((p) => cartao(p, col.id, grande))
                  )}
                </div>
              </section>
            );
          })}
        </div>
      </div>
    );
  }

  const chaveImpressao = (
    <label className="flex min-h-11 cursor-pointer items-center gap-2 rounded-[10px] border border-admin-border bg-admin-card px-3 sm:min-h-10" title="Imprimir pedidos novos neste aparelho">
      <Printer className="size-4 text-admin-muted-foreground" />
      <span className="text-sm font-bold">
        Imprimir novos: <span className={autoImpressao.ativo ? "text-sit-pronto" : "text-admin-muted-foreground"}>{autoImpressao.ativo ? "ligado" : "desligado"}</span>
      </span>
      <Switch checked={autoImpressao.ativo} onCheckedChange={autoImpressao.alternar} aria-label="Imprimir pedidos novos automaticamente neste aparelho" />
    </label>
  );

  const relogio = new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" }).format(new Date(agora));

  return (
    <AppShell lojaSlug={lojaSlug} nomeLoja={nomeLoja}>
      <div className="space-y-4">
        <PageHeader
          title="Pedidos"
          action={
            <Button variant="outline" className="h-11" onClick={() => setBalcao(true)}>
              <Maximize2 /> Modo Balcão <kbd className="hidden rounded bg-admin-muted px-1.5 text-xs sm:inline">F</kbd>
            </Button>
          }
        />

        <div className="flex flex-wrap items-center gap-2">
          <SearchBox placeholder="Buscar pedido" value={busca} onChange={setBusca} className="w-full sm:w-64" />
          <select
            aria-label="Filtrar por canal"
            value={origemFiltro}
            onChange={(e) => setOrigemFiltro(e.target.value)}
            className="h-11 min-w-0 flex-1 rounded-[10px] border border-admin-input/50 bg-admin-card px-3 text-sm font-semibold text-admin-foreground outline-none focus-visible:ring-2 focus-visible:ring-admin-ring sm:h-10 sm:flex-none"
          >
            <option value="todas">Todos os canais</option>
            {origensPresentes.map((o) => (
              <option key={o} value={o}>
                {nomeOrigem(o)}
              </option>
            ))}
          </select>
          {opcoesConta.length > 1 && (
            <select
              aria-label="Filtrar por conta"
              value={contaFiltro}
              onChange={(e) => setContaFiltro(e.target.value)}
              className="h-11 min-w-0 flex-1 rounded-[10px] border border-admin-input/50 bg-admin-card px-3 text-sm font-semibold text-admin-foreground outline-none focus-visible:ring-2 focus-visible:ring-admin-ring sm:h-10 sm:flex-none"
            >
              <option value="">Todas as contas</option>
              {[...new Set(opcoesConta.filter((o) => o.grupo).map((o) => o.grupo as string))].map((grupo) => (
                <optgroup key={grupo} label={grupo}>
                  {opcoesConta.filter((o) => o.grupo === grupo).map((o) => (
                    <option key={o.valor} value={o.valor}>
                      {o.rotulo}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          )}
          <Button
            variant="outline"
            aria-pressed={expedicao}
            className={cn("h-11 sm:h-10", expedicao && "border-admin-foreground bg-admin-foreground text-admin-card hover:bg-admin-foreground")}
            onClick={() => {
              naUrl({ filtro: expedicao ? null : "expedicao" });
              if (!expedicao) setAbaMobile("pronto");
            }}
          >
            <Bike /> Expedição
          </Button>
          <div className="sm:ml-auto">{chaveImpressao}</div>
        </div>

        {desconectado && (
          <p role="status" className="flex items-center gap-2 rounded-lg border border-admin-border bg-admin-muted px-3 py-2 text-xs font-semibold text-admin-muted-foreground">
            <WifiOff className="size-4 shrink-0" /> Sem conexão com a fila. Pedidos novos podem não aparecer; atualizamos assim que ela voltar.
          </p>
        )}

        <AvisoEstoquePedidos lojaSlug={lojaSlug} atualizarQuando={pedidos.length} />

        {soColeta && (
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-admin-border bg-admin-card px-4 py-2 text-sm font-bold">
            Mostrando só entregas prontas aguardando coleta.
            <button type="button" className="min-h-9 text-admin-primary underline" onClick={() => naUrl({ filtro: null })}>
              Ver todos os pedidos
            </button>
          </p>
        )}

        {atalho === "atencao" && atencao.length === 0 && (
          <p role="status" className="rounded-xl border border-admin-border bg-admin-card px-4 py-2.5 text-sm font-bold">
            Nenhum pedido precisa de atenção agora.
          </p>
        )}

        {atencao.length > 0 && (
          <section ref={secaoAtencao} aria-label="Precisa de atenção" className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-sit-pendente bg-sit-pendente-suave px-4 py-2.5">
            <h2 className="flex items-center gap-2 text-sm font-extrabold text-sit-pendente">
              <AlertTriangle className="size-5" /> Precisa de atenção
            </h2>
            <ul className="flex max-h-28 min-w-0 flex-wrap gap-2 overflow-y-auto">
              {atencao.map((a) => {
                const p = pedidos.find((x) => x.id === a.pedidoId);
                if (!p) return null;
                return (
                  <li key={`${a.tipo}:${a.pedidoId}`} className="min-w-0">
                    <button
                      type="button"
                      onClick={() => abrir(a.pedidoId)}
                      className={cn(
                        "flex min-h-11 items-center gap-2 rounded-lg border bg-admin-card px-2.5 py-1 text-left text-xs font-bold",
                        a.tipo === "perto" ? "border-admin-border text-sit-pendente" : "border-sit-erro text-sit-erro",
                      )}
                    >
                      {a.tipo === "perto" ? <Clock className="size-3.5 shrink-0" /> : <AlertTriangle className="size-3.5 shrink-0" />}
                      <span className="min-w-0 break-words">
                        {codigoPedido(p)}: {a.motivo}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        )}

        {busca.trim() && (
          <section aria-label="Resultados da busca" className="rounded-xl border border-admin-border bg-admin-card">
            <h2 className="px-4 pt-3 text-sm font-extrabold">
              {resultados.length === 0 ? "Nenhum pedido encontrado" : "Encontrados na fila e no histórico"}
            </h2>
            <ul className="max-h-64 divide-y divide-admin-border overflow-y-auto">
              {resultados.map((p) => {
                const etapa = etapaDoPedido(p);
                return (
                  <li key={p.id}>
                    <button type="button" onClick={() => abrir(p.id)} className="flex min-h-11 w-full flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2 text-left text-sm hover:bg-admin-muted">
                      <OrigemBadge origem={origemExibida(p)} conta={nomeDaConta(p)} />
                      <b className="tabular-nums">{codigoPedido(p)}</b>
                      <span className="min-w-0 flex-1 truncate">{p.cliente_nome}</span>
                      <span className={cn("text-xs font-extrabold", COR_SITUACAO[situacaoDoPedido(p)])}>
                        {etapa ? COLUNAS.find((c) => c.id === etapa)!.titulo : `${rotuloStatusPedido(p)} · histórico`}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        )}

        {quadro()}

      </div>

      {balcao && (
        <div className="fixed inset-0 z-40 overflow-y-auto bg-admin-background p-4 text-admin-foreground sm:p-6">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
              <p className="text-4xl font-extrabold tabular-nums sm:text-5xl">{relogio}</p>
              <div className="flex flex-wrap gap-2 text-sm font-extrabold">
                {(
                  [
                    ["em preparo", colunas.preparo.length, "preparo"],
                    ["prontos", colunas.pronto.length, "pronto"],
                    ["em entrega", colunas.entrega.length, "entrega"],
                    ["atrasados", atrasados, "erro"],
                  ] as const
                )
                  .filter(([, n, s]) => n > 0 || s === "preparo" || s === "pronto")
                  .map(([rotulo, n, s]) => (
                    <span key={s} className={cn("rounded-xl border border-admin-border bg-admin-card px-3 py-1", COR_SITUACAO[s])}>
                      <b className="text-2xl tabular-nums">{n}</b> {rotulo}
                    </span>
                  ))}
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {gestao && (
                <label className="flex min-h-11 cursor-pointer items-center gap-2 rounded-[10px] border border-admin-border bg-admin-card px-3 text-sm font-extrabold">
                  <span className={gestao.foraDoHorario ? "text-sit-pendente" : gestao.aberto ? "text-sit-pronto" : "text-sit-erro"}>
                    {gestao.foraDoHorario ? "Fora do horário" : gestao.aberto ? "Loja aberta" : "Loja fechada"}
                  </span>
                  <Switch checked={gestao.aberto} onCheckedChange={gestao.alternarAberto} aria-label="Alterar status da loja" />
                </label>
              )}
              {chaveImpressao}
              <Button variant="outline" className="h-11" onClick={() => setBalcao(false)}>
                <Minimize2 /> Sair do Modo Balcão <kbd className="ml-1 hidden rounded bg-admin-muted px-1.5 text-xs sm:inline">Esc</kbd>
              </Button>
            </div>
          </div>
          {quadro(true)}
        </div>
      )}

      <Dialog open={!!aberto} onOpenChange={(v) => !v && fecharDetalhe()}>
        {aberto && (
          <DialogContent className={cn(painelLateral, "flex flex-col gap-0 overflow-hidden p-0 max-sm:pb-0")}>
            <DialogHeader className="border-b border-admin-border p-4 pr-14 text-left sm:px-5 sm:pr-14">
              <div className="flex flex-wrap items-center gap-2">
                <OrigemBadge origem={origemExibida(aberto)} conta={nomeDaConta(aberto)} altura={22} />
                <SeloStatus pedido={aberto} />
              </div>
              <DialogTitle className="text-2xl font-extrabold">
                <span className={cn("tabular-nums", COR_SITUACAO[situacaoDoPedido(aberto)])}>{codigoPedido(aberto)}</span> {aberto.cliente_nome}
              </DialogTitle>
              <DialogDescription className="sr-only">Detalhes do pedido</DialogDescription>
            </DialogHeader>

            <div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-4 sm:p-5">
            {disputaDoPedido(aberto) && (
              <div className="space-y-3 rounded-lg border border-sit-erro bg-sit-erro-suave p-4">
                <p className="flex items-center gap-2 text-sm font-extrabold text-sit-erro">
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

            {nomeDaConta(aberto) === NOME_CONTA_NAO_IDENTIFICADA && (
              <p role="note" className="rounded-lg bg-sit-pendente-suave px-3 py-2 text-xs font-semibold text-sit-pendente">
                Pedido antigo sem a conta de origem comprovada. Como a loja tem mais de uma conta deste canal, o painel não envia ações ao marketplace para ele.
              </p>
            )}

            <DetalhePedidoCorpo
              pedido={aberto}
              totalPedidosDoCliente={aberto.cliente_id ? pedidosPorCliente.get(aberto.cliente_id) : undefined}
              avisos={
                <>
                  {etapaDoPedido(aberto) === "pronto" && lembreteEmbalagem(aberto) && (
                    <p className="flex items-center gap-2 rounded-lg bg-sit-pendente-suave px-3 py-2 text-sm font-extrabold text-sit-pendente">
                      <ShoppingBag className="size-4 shrink-0" /> {lembreteEmbalagem(aberto)}
                    </p>
                  )}
                  {aberto.sem_cobertura && (
                    <p className="rounded-lg bg-sit-erro-suave p-3 text-sm font-semibold text-sit-erro">Sem cobertura: este pedido deixou saldo negativo em {aberto.sem_cobertura.join(", ")}. Confira se dá pra produzir e ajuste o estoque.</p>
                  )}
                  {aberto.estoque_pendente && (
                    <p role="note" className="rounded-lg bg-sit-pendente-suave px-3 py-2 text-xs font-semibold text-sit-pendente">
                      Estoque pendente: estes itens não têm vínculo e não baixaram estoque: {aberto.estoque_pendente.join(", ")}. Vincule em Integrações &gt; Vincular produtos e regularize este pedido.
                    </p>
                  )}
                </>
              }
              entrega={
                <>
                  <DetalheExpedicao key={aberto.id} pedido={aberto} onDefinir={"pronto_em" in aberto ? onDefinirResponsavel : undefined} />
                  {ehEntregaPropria(aberto) && etapaDoPedido(aberto) === "entrega" && posicoes && (
                    <EstadoRastreioLinha atualizadoEm={posicoes[aberto.id] ?? null} agora={agora} />
                  )}
                  {onEntrega && ehEntregaPropria(aberto) && etapaDoPedido(aberto) === "entrega" && (
                    <div className="-mx-3">
                      <RastreioBotoes pedido={aberto} />
                    </div>
                  )}
                  {entregaIfood && <EntregaIfood key={`ifood-${aberto.id}`} pedido={aberto} />}
                  {entregaIfood && <EntregaIfoodPlataforma key={`ifood-plat-${aberto.id}`} pedido={aberto} />}
                </>
              }
            />
            </div>

            <div className="space-y-2 border-t border-admin-border bg-admin-card p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-5">
              {avisoOperacao(aberto)}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap gap-2">
                  {podeCancelar(aberto) && (
                    <Button variant="outline" className="h-11 border-sit-erro text-sit-erro" disabled={enviando(aberto)} onClick={() => abrirCancelamento(aberto)}>
                      <X /> Cancelar pedido
                    </Button>
                  )}
                  <Button variant="outline" className="h-11" onClick={() => imprimirComanda(aberto, nomeLoja)}>
                    <Printer /> Imprimir
                  </Button>
                </div>
                {botaoPasso(aberto, "h-12 px-6 max-sm:order-first max-sm:w-full")}
              </div>
            </div>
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
            <DialogDescription>{cancelando && cancelandoIfood ? `O cancelamento será enviado para ${nomeOrigem(cancelando.origem!)}. Esta ação não pode ser desfeita.` : cancelandoEntrega ? "Há um entregador do iFood chamado: a entrega também será cancelada no iFood. O cliente verá o pedido como cancelado. Esta ação não pode ser desfeita." : "O cliente verá o pedido como cancelado. Esta ação não pode ser desfeita."}</DialogDescription>
          </DialogHeader>
          {(cancelandoIfood || cancelandoEntrega) && (
            <fieldset className="space-y-2">
              <legend className="mb-1 text-sm font-semibold text-admin-foreground">{cancelandoEntrega ? "Motivo do cancelamento da entrega no iFood" : "Motivo do cancelamento"}</legend>
              {!motivosIfood && !erroMotivos && <p className="text-sm text-admin-muted-foreground">Buscando os motivos...</p>}
              {erroMotivos && (
                <p role="alert" className="text-sm font-medium text-admin-destructive">
                  {erroMotivos}
                </p>
              )}
              {motivosIfood?.length === 0 && (
                <p className="text-sm text-admin-muted-foreground">{cancelandoEntrega ? "O iFood não aceita mais cancelar a entrega (o entregador já pegou o pedido). Cancelar o pedido aqui NÃO cancela a corrida." : "Nenhum motivo foi liberado para este pedido."}</p>
              )}
              {motivosIfood?.map((m) => (
                <label key={m.codigo} className="flex cursor-pointer items-start gap-2 rounded-md border border-admin-input px-3 py-2 text-sm has-[:checked]:border-admin-foreground">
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
              disabled={cancelandoOcupado || (cancelandoEntrega && motivosIfood === null) || ((cancelandoIfood || (cancelandoEntrega && !!motivosIfood?.length)) && !motivoEscolhido)}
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
