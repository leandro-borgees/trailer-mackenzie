"use client";

// Quadro de Pedidos: Novos, Em preparo, Prontos e Em entrega na mesma tela. Dado real via
// AdminPedidosSupabase (realtime) ou mock via AdminPedidosMock. Regras de etapa, ordem, busca e
// "Precisa de atenção" ficam em src/lib/pedidos/quadro.ts. Concluídos e cancelados saem da fila,
// aparecem na busca e na aba "Histórico". O detalhe abre em painel lateral.
import { SeletorCanal } from "@/components/admin/teifood/seletor-canal";
import { codigoPedido, numeroCurto } from "@/lib/pedidos/codigo";
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { AlertTriangle, Bike, ChefHat, CircleCheck, ClipboardList, Clock, Loader2, Maximize2, Minimize2, Printer, RotateCw, ShoppingBag, SlidersHorizontal, Store, Truck, WifiOff, X, type LucideIcon, Check, Wallet, Settings, ChevronDown, Timer, UtensilsCrossed, Percent } from "lucide-react";
import { Button, type ButtonProps } from "@/components/ui/shadcn/button";
import { Switch } from "@/components/ui/shadcn/switch";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/shadcn/dropdown-menu";
import { PreviaComandaDialog } from "@/components/admin/teifood/PreviaComanda";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/shadcn/dialog";
// (reaproveita o Dialog acima pro modal de "Ajustes rápidos")
import { AppShell } from "@/components/admin/teifood/app-shell";
import { AvisoEstoquePedidos } from "@/components/admin/estoque/AvisoEstoquePedidos";
import { ChannelLogo, OrigemBadge } from "@/components/admin/teifood/origem-badge";
import { COR_SITUACAO, FUNDO_SITUACAO, SearchBox } from "@/components/admin/teifood/shared";
import { useGestao } from "@/components/admin/teifood/gestao-context";
import { duracao, formatDataHora, formatHora, formatMoney, formatNomeItemPedido } from "@/lib/format";
import { dataSP } from "@/lib/fuso";
import { cn } from "@/lib/cn";
import { marcarRolagem } from "@/lib/rolagem";
import { EVENTO_PEDIDO_ABERTO } from "@/lib/pedidos/eventos";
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
import { combinaBusca, etapaDoPedido, aguardandoColeta, itensDeAtencao, lembreteEmbalagem, novidades, ordenarEtapa, type Etapa, type Novidade } from "@/lib/pedidos/quadro";
import { motivosPara } from "@/lib/99food/motivos";
import { buscarMotivosCancelamentoIfood, type MotivoCancelamentoIfood } from "@/lib/data/pedidos-actions";
import { cancelarEntregaDoIfood, motivosCancelarEntregaIfood } from "@/lib/data/integracoes-actions";
import { entregaIfoodPodeCancelar } from "@/lib/ifood/shipping-tipos";

// "concluidos" existe só na tela: pedido retirado não é etapa ativa (etapaDoPedido segue devolvendo null).
type Coluna = Etapa | "concluidos";

/** Ação em andamento (ou que falhou) num pedido. */
export type OperacaoPedido = { estado: "enviando" } | { estado: "falhou"; erro: string; repetir: () => void };

const emPreparoStatus: StatusPedido[] = ["em_preparo", "recebido"];
// Só dá pra cancelar antes de ficar pronto. A 99Food também aceita cancelar pedido pronto, ainda não encerrado.
// pedido a receber também: o cliente pode não aparecer ou recusar na porta
const podeCancelar = (p: PedidoAdmin) => emPreparoStatus.includes(p.status) || (p.status === "finalizado" && (p.origem === "99food" || !!p.recebimento_pendente));

const COLUNAS: { id: Coluna; titulo: string; icone: LucideIcon; cor: string; selo: string; borda: string; vazio: string; topo?: string }[] = [
  { id: "novos", titulo: "Novos", icone: ClipboardList, cor: "text-navy", selo: "bg-mostarda text-titulo", borda: "border-botao", vazio: "Pedidos pagos já chegam confirmados, direto em Em preparo." },
  { id: "preparo", titulo: "Em preparo", icone: ChefHat, cor: "text-sit-preparo", selo: "bg-sit-preparo text-white", borda: "border-sit-preparo", vazio: "Fila livre. Avisamos com som quando chegar pedido." },
  { id: "pronto", titulo: "Prontos", icone: CircleCheck, cor: "text-sit-pronto", selo: "bg-sit-pronto text-white", borda: "border-sit-pronto", vazio: "Nada esperando no balcão." },
  { id: "entrega", titulo: "Em entrega", icone: Truck, cor: "text-sit-entrega", selo: "bg-sit-entrega text-white", borda: "border-sit-entrega", vazio: "Nenhuma entrega na rua." },
  { id: "concluidos", titulo: "Concluídos", icone: CircleCheck, cor: "text-sit-concluido", selo: "bg-sit-concluido text-white", borda: "border-sit-concluido", vazio: "Nenhum pedido concluído hoje." },
];

// Menu "Ajustes rápidos" da fila: abre num modal grande (iframe), sem sair da tela de Pedidos.
// Só o que o dia a dia da fila pede com frequência; configuração rara fica só em Gestão de verdade.
const AJUSTES_RAPIDOS: { titulo: string; caminho: string; icone: LucideIcon }[] = [
  { titulo: "Impressão", caminho: "impressao", icone: Printer },
  { titulo: "Cardápio (pausar/reativar)", caminho: "cardapio/disponibilidade", icone: UtensilsCrossed },
  { titulo: "Frete e margem", caminho: "loja/frete", icone: Percent },
  { titulo: "Acréscimo de tempo", caminho: "tempo-entrega", icone: Timer },
  { titulo: "Horário e abertura da loja", caminho: "loja?secao=entrega", icone: Store },
];

/** Tempo curto do canto do cartão: "agora", "7 min", "2 h", "3 d". */
const tempoCurto = (iso: string, agora: number) => formatarDecorrido(iso, agora).replace(/^há /, "");

/** "Novo" = ainda não aberto neste aparelho. Só visual: não aceita nem muda o pedido. */
// agendado pra outro dia precisa mostrar a data
const quandoAgendado = (iso: string) => (new Date(iso).toDateString() === new Date().toDateString() ? formatHora(iso) : formatDataHora(iso));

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
  if (agora > fim) return { tom: "atrasado" as const, texto: `Atrasado ${duracao(Math.max(minutos(agora - fim), 1))}`, razao: 1 };
  return { tom: razao > 0.7 ? ("atencao" as const) : ("ok" as const), texto: `${Math.max(minutos(fim - agora), 1)} min restantes`, razao };
}

const MAX_CONCLUIDOS_NO_QUADRO = 30;

/** Liga e desliga a impressão automática deste aparelho; quem imprime é o AutoImpressao,
 * no layout da Gestão, em qualquer tela. */
function useAutoImpressao(lojaSlug: string) {
  const chaveAuto = `trailler:autoimprimir:${lojaSlug}`;
  const [ativo, setAtivo] = useState(false);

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

/** Contagem regressiva do cancelamento: só este trecho se redesenha a cada segundo, não o quadro. */
function Contagem({ expiraEm }: { expiraEm: string | null }) {
  const [agora, setAgora] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setAgora(Date.now()), 1_000);
    return () => clearInterval(t);
  }, []);
  return <span suppressHydrationWarning className="tabular-nums">{formatarRestante(expiraEm, agora)}</span>;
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
  function sairDoBalcao() {
    setBalcao(false);
    if (new URLSearchParams(window.location.search).has("modo")) naUrl({ modo: null });
  }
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
  const [motivoLivre, setMotivoLivre] = useState("");
  const [respondendo, setRespondendo] = useState(false);
  const [agora, setAgora] = useState(() => Date.now());
  // o item "Balcão" do menu abre a fila já no Modo Balcão (?modo=balcao)
  const modo = params.get("modo");
  const [balcao, setBalcao] = useState(() => modo === "balcao");
  const [modoVisto, setModoVisto] = useState(modo);
  if (modo !== modoVisto) {
    setModoVisto(modo);
    if (modo === "balcao") setBalcao(true);
  }
  const soColeta = filtro === "coleta";
  const expedicao = filtro === "expedicao" || soColeta;
  // sem escolha do operador, a fila abre em Novos quando há algo lá, senão em Em preparo
  const [abaTocada, setAbaMobile] = useState<Coluna | null>(atalho === "coleta" || atalho === "expedicao" ? "pronto" : null);
  const abaEscolhida: Coluna = abaTocada ?? (pedidos.some((p) => etapaDoPedido(p) === "novos") ? "novos" : "preparo");
  const colunasVisiveis = COLUNAS.filter((c) => !expedicao || c.id === "pronto" || c.id === "entrega");
  // Modo Balcão (TV da cozinha): mantém Concluídos (confirma visualmente que o pedido saiu da fila) e
  // tira "Novos" (pedido pago já entra direto em Em preparo, então essa coluna fica vazia o dia
  // inteiro — não vale a tela de uma TV).
  const colunasDoBalcao = colunasVisiveis.filter((c) => c.id !== "novos");
  // no celular a busca e os filtros ficam recolhidos, a não ser que algum esteja em uso
  const [filtrosAbertos, setFiltrosAbertos] = useState(false);
  // "Ajustes rápidos" da fila: abre a tela escolhida num modal (iframe), sem sair de Pedidos.
  const [ajusteAberto, setAjusteAberto] = useState<{ titulo: string; url: string } | null>(null);
  const gestao = useGestao();
  const abaMobile = colunasVisiveis.some((c) => c.id === abaEscolhida) ? abaEscolhida : "pronto";
  const secaoAtencao = useRef<HTMLElement>(null);
  useEffect(() => {
    if (atalho === "atencao") secaoAtencao.current?.scrollIntoView({ block: "center" });
  }, [atalho]);
  const autoImpressao = useAutoImpressao(lojaSlug);

  // "há X min" atualiza sozinho sem precisar recarregar a tela
  useEffect(() => {
    const t = setInterval(() => setAgora(Date.now()), 15_000);
    return () => clearInterval(t);
  }, []);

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
  // pedido aberto na tela (clique ou link): o alerta sonoro para de repetir
  useEffect(() => {
    if (abertoId) window.dispatchEvent(new CustomEvent(EVENTO_PEDIDO_ABERTO, { detail: abertoId }));
  }, [abertoId]);
  // o que chegou ou mudou de etapa agora há pouco: a marca some sozinha, pra não animar de novo ao trocar de aba ou filtro
  const etapasAntes = useRef<Map<string, Etapa | null> | null>(null);
  const [recentes, setRecentes] = useState<Map<string, Novidade>>(() => new Map());
  useEffect(() => {
    const agoraSao = new Map(pedidos.map((p) => [p.id, etapaDoPedido(p)]));
    const novas = etapasAntes.current ? novidades(etapasAntes.current, agoraSao) : new Map<string, Novidade>();
    etapasAntes.current = agoraSao;
    if (novas.size) setRecentes(novas);
  }, [pedidos]);
  useEffect(() => {
    if (!recentes.size) return;
    const t = setTimeout(() => setRecentes(new Map()), 2_500);
    return () => clearTimeout(t);
  }, [recentes]);
  function abrir(id: string) {
    detalheEmpilhado.current = !abertoId;
    naUrl({ pedido: id }, !abertoId);
    marcar(id);
  }
  const posicoes = usePosicoes(pedidos.filter((p) => etapaDoPedido(p) === "entrega" && ehEntregaPropria(p)).map((p) => p.id));

  // canais da loja que aparecem na fila de hoje; a contagem é a dos cartões do quadro
  const noQuadro = useMemo(() => {
    const hoje = dataSP(new Date(agora));
    return pedidos.filter((p) => etapaDoPedido(p) || (p.status === "retirado" && dataSP(new Date(p.concluido_em ?? p.criado_em)) === hoje));
  }, [pedidos, agora]);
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
    const grupos: Record<Coluna, PedidoAdmin[]> = { novos: [], preparo: [], pronto: [], entrega: [], concluidos: [] };
    for (const p of doCanal) {
      const col = etapaDoPedido(p);
      if (col && combina(p, busca) && (!soColeta || (aguardandoColeta(p)))) grupos[col].push(p);
    }
    for (const c of ["novos", "preparo", "pronto", "entrega"] as const) grupos[c] = ordenarEtapa(grupos[c], disputas);
    const hoje = dataSP(new Date(agora));
    const fim = (p: PedidoAdmin) => p.concluido_em ?? p.criado_em;
    grupos.concluidos = doCanal
      .filter((p) => p.status === "retirado" && dataSP(new Date(fim(p))) === hoje && combina(p, busca))
      .sort((a, b) => Date.parse(fim(b)) - Date.parse(fim(a)));
    return grupos;
  }, [doCanal, busca, disputas, soColeta, combina, agora]);

  // resumo do dia no topo (fuso de Brasília): pedidos pagos não cancelados
  const resumoDoDia = useMemo(() => {
    const hoje = dataSP(new Date(agora));
    const doDia = pedidos.filter((p) => p.status !== "cancelado" && dataSP(new Date(p.criado_em)) === hoje);
    const preparos = doDia.flatMap((p) => (p.pronto_em ? [(Date.parse(p.pronto_em) - Date.parse(p.criado_em)) / 60_000] : [])).sort((a, b) => a - b);
    const meio = preparos.length >> 1;
    return {
      pedidos: doDia.length,
      // o que ainda vai ser pago na entrega só vira venda no recebimento
      vendas: doDia.filter((p) => !p.recebimento_pendente).reduce((s, p) => s + p.valor_total, 0),
      preparo: preparos.length ? Math.round(preparos.length % 2 ? preparos[meio] : (preparos[meio - 1] + preparos[meio]) / 2) : null,
    };
  }, [pedidos, agora]);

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
  const [previa, setPrevia] = useState<PedidoAdmin | null>(null);
  const pedidosPorCliente = useMemo(() => {
    const m = new Map<string, number>();
    pedidos.filter((p) => p.status !== "cancelado" && p.cliente_id).forEach((p) => m.set(p.cliente_id!, (m.get(p.cliente_id!) ?? 0) + 1));
    return m;
  }, [pedidos]);

  // Pedido do iFood: o iFood diz quais motivos aceita pra cada pedido e o lojista escolhe um.
  const cancelandoIfood = cancelando?.origem === "ifood" || cancelando?.origem === "99food";
  // Pedido do SITE com entregador do iFood chamado: cancelar o pedido tem que cancelar a corrida (senão o iFood segue procurando e cobrando).
  const cancelandoEntrega = cancelando?.origem === "proprio" && entregaIfoodPodeCancelar(cancelando.entrega_dados?.ifood);
  const recusaDeNovo = !!cancelando && etapaDoPedido(cancelando) === "novos";
  const [cancelandoOcupado, setCancelandoOcupado] = useState(false);
  const pedidoDosMotivos = useRef<string | null>(null);
  function abrirCancelamento(p: PedidoAdmin) {
    setCancelando(p);
    setMotivosIfood(null);
    setMotivoEscolhido("");
    setMotivoLivre("");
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
    onAvancar(cancelando.id, "cancelado", cancelandoIfood ? motivoEscolhido : motivoLivre.trim());
    setCancelando(null);
  }

  /** Próximo passo do pedido, conforme a etapa e o canal (null = nada a fazer aqui). */
  function proximoPasso(p: PedidoAdmin): { rotulo: string; variante: ButtonProps["variant"]; executar: () => void; abrePedido?: boolean } | null {
    const etapa = etapaDoPedido(p);
    // a receber: o banco não deixa concluir antes do recebimento, que é registrado no detalhe
    if (p.recebimento_pendente && (etapa === "entrega" || (etapa === "pronto" && !temEtapaDeEntrega(p)))) {
      return { rotulo: "Receber pagamento", variante: "concluir", abrePedido: true, executar: () => {} };
    }
    switch (etapa) {
      case "novos":
        return { rotulo: "Aceitar pedido", variante: "aceitar", executar: () => onAvancar(p.id, "em_preparo") };
      case "preparo":
        return { rotulo: "Marcar pronto", variante: "pronto", executar: () => onAvancar(p.id, "finalizado") };
      case "pronto":
        if (p.origem === "99food" && p.origem_dados?.tipo === "entrega") {
          // entrega da 99: conclui sozinho quando ela avisar; não há o que tocar aqui.
          if (p.origem_dados.entregue_por !== "MERCHANT") return null;
          return { rotulo: "Concluir", variante: "concluir", executar: () => onAvancar(p.id, "retirado") };
        }
        // entregador do iFood: quem registra a saída e conclui é o iFood; concluir aqui fecharia o pedido só do nosso lado.
        if (p.origem === "ifood" && modalidade(p) === "marketplace") return null;
        if (temEtapaDeEntrega(p)) {
          return onEntrega ? { rotulo: "Despachar", variante: "despachar", executar: () => onEntrega(p.id, "a_caminho") } : null;
        }
        return {
          rotulo: ehEntrega(p) ? "Confirmar coleta" : "Entregar ao cliente",
          variante: ehEntrega(p) ? "despachar" : "entregar",
          executar: () => onAvancar(p.id, "retirado"),
        };
      case "entrega":
        // na rua com o entregador do canal: quem conclui é o canal
        if (modalidade(p) === "marketplace") return null;
        return onEntrega ? { rotulo: "Concluir", variante: "concluir", executar: () => onEntrega(p.id, "entregue") } : null;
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
      <Button variant={passo.variante} className={cn("font-extrabold", className)} disabled={enviando(p)} onClick={passo.abrePedido ? () => abrir(p.id) : passo.executar}>
        {enviando(p) ? (
          <>
            <Loader2 className="animate-spin" /> Enviando…
          </>
        ) : (
          <>
            {passo.variante === "despachar" ? <Truck /> : passo.variante === "aceitar" ? null : <Check />}
            {passo.rotulo}
          </>
        )}
      </Button>
    );
  }

  const filtrosVisiveis = filtrosAbertos || !!busca || origemFiltro !== "todas" || !!contaFiltro || expedicao;
  // resumo da faixa de atenção; amarela só quando tudo ainda está dentro do prazo
  const soPerto = atencao.every((a) => a.tipo === "perto");
  const resumoAtencao = (
    [
      ["falha", "ação falhou", "ações falharam"],
      ["disputa", "cancelamento pedido", "cancelamentos pedidos"],
      ["atrasado", "pedido atrasado", "pedidos atrasados"],
      ["perto", "pedido perto do prazo", "pedidos perto do prazo"],
    ] as const
  )
    .map(([tipo, um, varios]) => {
      const n = atencao.filter((a) => a.tipo === tipo).length;
      return n ? `${n} ${n === 1 ? um : varios}` : null;
    })
    .filter(Boolean)
    .join(" · ");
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
        if (passo && !passo.abrePedido) {
          passo.executar();
          fecharDetalhe();
        }
      } else if (tecla === "f" && !algumDialogo) {
        if (balcao) sairDoBalcao();
        else setBalcao(true);
      } else if (e.key === "Escape" && balcao && !algumDialogo) {
        sairDoBalcao();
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
    const lembrete = col === "pronto" ? lembreteEmbalagem(p) : null;
    // canto do cartão: há quanto tempo está na etapa (sem horário confiável, não mostra nada)
    const desde = col === "pronto" ? p.pronto_em : col === "entrega" ? p.saiu_em : p.criado_em;
    const dica = col === "pronto" ? "Pronto" : col === "entrega" ? "Saiu para entrega" : "Chegou";
    const conta = nomeDaConta(p);
    const podeRecusar = col === "novos" && podeCancelar(p);
    const concluido = col === "concluidos";
    const retirada = !ehEntrega(p);
    const texto = grande ? "text-base" : "text-sm";
    const altura = grande ? "h-14 text-base" : "h-11 lg:h-10";
    const novidade = col === "concluidos" ? undefined : recentes.get(p.id);
    return (
      <article
        key={p.id}
        className={cn(
          novidade && "mv-entrou",
          novidade === "chegou" && "mv-chegou",
          "relative overflow-hidden rounded-[10px] border bg-admin-card text-admin-foreground shadow-(--mv-sombra)",
          disputa || atrasado ? "border-sit-erro" : novo ? "border-navy/50" : "border-admin-border",
          (disputa || atrasado) && "border-l-4",
          col === "novos" && "border-l-4 border-l-destaque",
        )}
      >
        <button type="button" onClick={() => abrir(p.id)} className="block w-full p-3 pb-2.5 text-left">
          <div className="flex items-center gap-x-2">
            <span className={cn("min-w-0 truncate font-extrabold tabular-nums text-titulo", grande ? "text-2xl" : "text-sm tracking-tight min-[1600px]:text-base")}>
              #{numeroCurto(p)}
            </span>
            {desde && (
              <span title={`${dica} ${formatarDecorrido(desde, agora)}`} className={cn("ml-auto inline-flex items-center gap-1 whitespace-nowrap font-semibold tabular-nums", texto, atrasado && "font-extrabold text-sit-erro")}>
                <Clock className="size-3.5" aria-hidden /> <span className="sr-only">{dica} há </span>{tempoCurto(desde, agora)}
              </span>
            )}
          </div>
          <div className="mt-1">
            <OrigemBadge origem={origemExibida(p)} altura={grande ? 22 : 18} limpo />
          </div>
          <p className={cn("mt-1 break-words font-extrabold leading-snug", grande ? "text-lg" : "text-[0.95rem]")}>{p.cliente_nome}</p>
          <div className={cn("mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1", texto)}>
            <span className="inline-flex items-center gap-1.5">
              {retirada ? <Store className="size-4 shrink-0" aria-hidden /> : <Truck className="size-4 shrink-0" aria-hidden />}
              {retirada ? "Retirada no balcão" : col === "pronto" || col === "entrega" ? rotuloModalidade(p) : "Entrega"}
            </span>
            {conta && <span className="max-w-full truncate rounded-md bg-coluna px-1.5 text-xs font-bold" title={`Conta: ${conta}`}>{conta}</span>}
            {sla && (
              <span className={cn("ml-auto rounded-full text-xs font-bold", atrasado ? cn("px-2 py-0.5 font-extrabold", FUNDO_SITUACAO.erro) : sla.tom === "atencao" ? "text-sit-preparo" : "text-admin-muted-foreground")}>
                {!atrasado && p.origem_dados?.agendado_para ? `Agendado ${quandoAgendado(p.origem_dados.agendado_para)}` : sla.texto.replace(" restantes", " de prazo")}
              </span>
            )}
            {novo && <span className="rounded-full bg-acao-suave px-2 text-xs font-extrabold text-acao">Novo</span>}
            {p.sem_cobertura && (
              <span title={`Saldo negativo: ${p.sem_cobertura.join(", ")}`} className={cn("rounded-full px-2 text-xs font-extrabold", FUNDO_SITUACAO.erro)}>Sem cobertura</span>
            )}
            {p.estoque_pendente && (
              <span title={`Itens sem vínculo de estoque: ${p.estoque_pendente.join(", ")}`} className={cn("rounded-full px-2 text-xs font-extrabold", FUNDO_SITUACAO.pendente)}>Estoque pendente</span>
            )}
          </div>

          {disputa && (
            <p className="mt-2 flex items-center gap-1 rounded bg-sit-erro-suave px-2 py-1 text-xs font-extrabold text-sit-erro">
              <AlertTriangle className="size-3.5 shrink-0" /> Cliente pediu cancelar · <Contagem expiraEm={disputa.expira_em} />
            </p>
          )}

          <ul className={cn("mt-1 space-y-0.5", texto)}>
            {p.itens.map((i) => (
              <li key={i.id} className="break-words">
                {i.quantidade}× {formatNomeItemPedido(i.nome_produto_no_momento, i.tamanho_nome)}
                {(col === "novos" || col === "preparo") &&
                  i.opcoes?.map((o, idx) => (
                    <span key={idx} className="block pl-5 text-xs text-admin-muted-foreground">
                      + {o.quantidade > 1 ? `${o.quantidade}x ` : ""}
                      {o.nome}
                    </span>
                  ))}
                {(col === "novos" || col === "preparo") && i.observacoes && (
                  <span className="ml-5 mt-0.5 block w-fit rounded-md bg-sit-pendente-suave px-2 py-0.5 text-xs font-semibold text-sit-pendente">{i.observacoes}</span>
                )}
              </li>
            ))}
          </ul>
          {(col === "novos" || col === "preparo") && (p.observacao || p.origem_dados?.observacoes) && (
            <p className="mt-1 flex items-start gap-1.5 rounded-md bg-sit-pendente-suave px-2 py-1 text-xs font-semibold text-sit-pendente">
              <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
              <span className="min-w-0 break-words">{p.observacao || p.origem_dados?.observacoes}</span>
            </p>
          )}

          {col === "pronto" && !retirada && (
            <p className={cn("mt-2 w-fit rounded-md px-2 py-0.5 text-xs font-extrabold", FUNDO_SITUACAO.pendente)}>
              {situacaoPronto(p)}
              {modalidade(p) === "propria" && responsavelDoPedido(p) ? ` · ${responsavelDoPedido(p)}` : ""}
            </p>
          )}
          {col === "entrega" && (
            <div className="mt-2 space-y-1">
              <p className="text-xs font-bold text-admin-muted-foreground">
                {modalidade(p) === "marketplace" ? "Com o entregador do canal, que conclui o pedido" : responsavelDoPedido(p) ? `Com ${responsavelDoPedido(p)}` : "Entregador não identificado"}
              </p>
              {ehEntregaPropria(p) && posicoes && <EstadoRastreioLinha atualizadoEm={posicoes[p.id] ?? null} agora={agora} />}
            </div>
          )}
          {lembrete && (
            <p className="mt-2 flex items-center gap-1.5 rounded-md bg-sit-pendente-suave px-2 py-1 text-xs font-extrabold text-sit-pendente">
              <ShoppingBag className="size-3.5 shrink-0" /> {lembrete}
            </p>
          )}
          {col === "pronto" && p.origem_dados?.codigo_coleta && <p className="mt-2 text-xs font-extrabold">Código de coleta: {p.origem_dados.codigo_coleta}</p>}

          <p className={cn("mt-2 border-t border-admin-border pt-2", texto)}>
            Total: <span className={cn("font-extrabold tabular-nums", grande ? "text-xl" : "text-base")}>{formatMoney(p.valor_total)}</span>
          </p>
        </button>
        {concluido && (
          <p className="mx-3 mb-3 flex items-center justify-center gap-1.5 rounded-lg bg-sit-concluido-suave py-1.5 text-xs font-extrabold text-sit-concluido">
            <CircleCheck className="size-4" aria-hidden /> Concluído{p.concluido_em ? ` às ${formatHora(p.concluido_em)}` : ""}
          </p>
        )}
        {(proximoPasso(p) || operacoes[p.id] || podeRecusar) && (
          <div className="space-y-2 px-3 pb-3">
            {avisoOperacao(p)}
            <div className={cn("flex flex-wrap gap-2", "[&>button]:min-w-[5.5rem] [&>button]:flex-1 [&>button]:px-2")}>
              {botaoPasso(p, altura)}
              {podeRecusar && (
                <Button variant="recusar" className={cn("font-extrabold", altura)} disabled={enviando(p)} onClick={() => abrirCancelamento(p)}>
                  Recusar
                </Button>
              )}
            </div>
          </div>
        )}
        {col === "entrega" && onEntrega && ehEntregaPropria(p) && (
          <div className={grande ? undefined : "lg:[&_a]:min-h-9 lg:[&_a]:py-1 lg:[&_a]:text-xs lg:[&_button]:size-9 lg:max-xl:[&_a_svg]:hidden lg:max-xl:[&_div]:flex-wrap lg:max-xl:[&_a]:basis-full"}>
            <RastreioBotoes pedido={p} grande={grande} />
          </div>
        )}
      </article>
    );
  }

  function quadro(grande?: boolean) {
    const visiveis = grande ? colunasDoBalcao : colunasVisiveis;
    // o Modo Balcão não tem "Concluídos": a aba escolhida fora dele cai na primeira
    const aba = visiveis.some((c) => c.id === abaMobile) ? abaMobile : visiveis[0]?.id;
    return (
      <div>
        <div ref={marcarRolagem} className="mv-rolagem-x flex overflow-x-auto border-b border-admin-border [scrollbar-width:none] lg:hidden" role="tablist" aria-label="Etapas do pedido">
          {visiveis.map((col) => (
            <button
              key={col.id}
              type="button"
              role="tab"
              aria-selected={aba === col.id}
              className={cn(
                "flex min-h-11 flex-auto items-center justify-center gap-1 whitespace-nowrap border-b-[3px] px-0.5 text-xs font-extrabold sm:text-sm",
                aba === col.id ? "border-botao text-titulo" : "border-transparent text-admin-foreground",
              )}
              onClick={() => setAbaMobile(col.id)}
            >
              {col.titulo}
              <span className={cn("min-w-5 rounded-md px-1 text-center text-xs tabular-nums", aba === col.id ? col.selo : "bg-coluna")}>
                {colunas[col.id].length}
              </span>
            </button>
          ))}
        </div>
        <div
          ref={marcarRolagem}
          className={cn(
            "mv-rolagem-x mt-3 grid grid-cols-1 gap-2.5 lg:mt-0 xl:gap-3",
            visiveis.length === 2 ? "lg:grid-cols-2" : visiveis.length === 4 ? "lg:grid-cols-4" : "lg:grid-cols-[repeat(4,minmax(11.25rem,1fr))_minmax(11rem,0.9fr)] lg:overflow-x-auto lg:pb-1",
          )}
        >
          {visiveis.map((col) => {
            const lista = colunas[col.id];
            const Icone = col.icone;
            return (
              <section
                key={col.id}
                aria-label={col.titulo}
                className={cn(
                  "min-w-0 flex-col lg:rounded-xl lg:bg-coluna lg:p-2",
                  !grande && "lg:min-h-[calc(100dvh-17rem)]",
                  aba !== col.id ? "hidden lg:flex" : "flex",
                )}
              >
                <header className={cn("mb-2 hidden items-center gap-2 rounded-lg border px-2.5 py-2 lg:flex", col.topo ?? "border-admin-border bg-admin-card text-titulo")}>
                  <Icone className={cn("size-5 shrink-0 lg:max-[1439px]:hidden", col.id === "concluidos" && !grande && "lg:max-[1599px]:hidden")} aria-hidden />
                  <h2 className={cn("min-w-0 flex-1 truncate font-extrabold", grande ? "text-xl" : "text-base")}>{col.titulo}</h2>
                  <span className={cn("grid h-7 min-w-8 place-items-center rounded-md px-2 text-sm font-extrabold tabular-nums", col.selo)}>{lista.length}</span>
                </header>
                <div className={cn("grid auto-rows-max content-start gap-2.5 md:max-lg:grid-cols-2", !grande && "lg:max-h-[calc(100dvh-20rem)] lg:overflow-y-auto lg:[scrollbar-width:thin]")}>
                  {lista.length === 0 ? (
                    <p
                      className={cn(
                        "col-span-full rounded-[10px] border border-dashed border-campo/40 text-center text-admin-muted-foreground",
                        grande ? "px-4 py-16 text-lg font-semibold" : "px-3 py-6 text-xs",
                      )}
                    >
                      {busca.trim() || origemFiltro !== "todas" || contaFiltro ? "Nenhum pedido com esse filtro." : col.vazio}
                    </p>
                  ) : (
                    lista.slice(0, col.id === "concluidos" ? MAX_CONCLUIDOS_NO_QUADRO : undefined).map((p) => cartao(p, col.id, grande))
                  )}
                  {col.id === "concluidos" && (
                    <Link href={`/l/${lojaSlug}/gestao/pedidos/historico`} className="flex min-h-11 items-center justify-center text-xs font-bold text-admin-foreground underline">
                      Ver histórico completo
                    </Link>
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
      <span className="whitespace-nowrap text-sm font-bold">Imprimir novos</span>
      <Switch checked={autoImpressao.ativo} onCheckedChange={autoImpressao.alternar} aria-label="Imprimir pedidos novos automaticamente neste aparelho" />
    </label>
  );

  const relogio = new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" }).format(new Date(agora));

  return (
    <AppShell lojaSlug={lojaSlug} nomeLoja={nomeLoja}>
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
          <div className="flex flex-1 items-center justify-between gap-3 md:flex-none">
            <div>
              <h1 className="text-2xl font-extrabold leading-tight tracking-tight text-titulo md:text-[1.75rem]">Pedidos</h1>
            </div>
            <Button variant="outline" className="h-11 md:hidden" aria-expanded={filtrosVisiveis} onClick={() => setFiltrosAbertos(!filtrosVisiveis)}>
              <SlidersHorizontal /> Filtros
            </Button>
          </div>
          <dl className="grid w-full grid-cols-3 gap-px overflow-hidden rounded-mv border border-admin-border bg-admin-border shadow-(--mv-sombra) md:grid-cols-4 md:w-auto">
            {(
              [
                ["Pedidos hoje", String(resumoDoDia.pedidos), ShoppingBag],
                ["Vendas hoje", formatMoney(resumoDoDia.vendas), Wallet],
                ["Preparo (mediana)", resumoDoDia.preparo === null ? "–" : `${resumoDoDia.preparo} min`, Clock],
                ["Operação", gestao ? (gestao.foraDoHorario ? "Fora do horário" : gestao.aberto ? "Loja aberta" : "Loja fechada") : "–", Store],
              ] as const
            ).map(([rotulo, valor, Icone]) => (
              <div key={rotulo} className={cn("relative bg-admin-card px-2 py-1.5 md:py-2 md:pl-12 md:pr-4", rotulo === "Operação" && "max-md:hidden")}>
                <Icone className="absolute left-4 top-1/2 size-5 -translate-y-1/2 text-navy max-md:hidden" aria-hidden />
                <dt className="text-xs font-semibold text-admin-muted-foreground">{rotulo}</dt>
                <dd className="whitespace-nowrap text-base font-extrabold tabular-nums">{valor}</dd>
              </div>
            ))}
          </dl>
        </div>

        <div className="flex flex-wrap items-center gap-2">
        <div role="group" aria-label="Filtrar por canal" className={cn("min-w-0 gap-2 overflow-x-auto [scrollbar-width:none] md:flex md:flex-wrap", filtrosVisiveis ? "flex" : "hidden")}>
          {["todas", ...origensPresentes].map((o) => {
            const ativo = origemFiltro === o;
            const n = o === "todas" ? noQuadro.length : noQuadro.filter((p) => origemExibida(p) === o).length;
            return (
              <button
                key={o}
                type="button"
                aria-pressed={ativo}
                onClick={() => setOrigemFiltro(o)}
                className={cn(
                  "flex min-h-11 shrink-0 items-center gap-2 rounded-[10px] border px-3 text-sm font-bold",
                  ativo ? "border-botao bg-destaque-suave text-navy" : "border-admin-border bg-admin-card text-admin-foreground hover:bg-acao-suave",
                )}
              >
                {o !== "todas" && (
                  <span className={cn("grid place-items-center", ativo && "rounded bg-white p-0.5")}>
                    <ChannelLogo origem={o} altura={18} />
                  </span>
                )}
                {o === "todas" ? "Todos os canais" : nomeOrigem(o)}
                <span className={cn("min-w-5 rounded-md px-1 text-center text-xs tabular-nums", ativo ? "bg-white/20" : "bg-coluna")}>{n}</span>
              </button>
            );
          })}
        </div>
          <div className={cn("w-full md:ml-auto md:block md:w-72", filtrosVisiveis ? "block" : "hidden")}>
            <SearchBox placeholder="Buscar pedido ou cliente" value={busca} onChange={setBusca} className="w-full [&_input]:h-11" />
          </div>
        </div>

        <div className={cn("flex-wrap items-center gap-2 md:flex", filtrosVisiveis ? "flex" : "hidden")}>
          {opcoesConta.length > 1 && (
            <SeletorCanal
              rotulo="Filtrar por conta"
              className="min-w-40 flex-1 sm:flex-none"
              value={contaFiltro}
              onChange={setContaFiltro}
              opcoes={opcoesConta.map((o) => ({ valor: o.valor, rotulo: o.rotulo, origem: o.grupo ? (o.grupo === "iFood" ? "ifood" : "99food") : undefined }))}
            />
          )}
          <Button
            variant="outline"
            aria-pressed={expedicao}
            className={cn("h-11 border-admin-border", expedicao && "border-botao bg-destaque-suave text-navy hover:bg-destaque-suave")}
            onClick={() => {
              naUrl({ filtro: expedicao ? null : "expedicao" });
              if (!expedicao) setAbaMobile("pronto");
            }}
          >
            <Bike /> Expedição
          </Button>
          <Button variant="outline" className="h-11 border-admin-border" title="Atalho: F" onClick={() => setBalcao(true)}>
            <Maximize2 /> Modo balcão
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" className="h-11 border-admin-border">
                <Settings /> Ajustes rápidos <ChevronDown className="size-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-64">
              <DropdownMenuLabel>Abre numa janela aqui mesmo, sem sair da fila</DropdownMenuLabel>
              <DropdownMenuSeparator />
              {AJUSTES_RAPIDOS.map(({ titulo, caminho, icone: Icone }) => (
                <DropdownMenuItem
                  key={caminho}
                  onSelect={() => setAjusteAberto({ titulo, url: `/l/${lojaSlug}/gestao/${caminho}${caminho.includes("?") ? "&" : "?"}embutido=1` })}
                >
                  <Icone /> {titulo}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
          <Dialog open={!!ajusteAberto} onOpenChange={(aberto) => !aberto && setAjusteAberto(null)}>
            <DialogContent className="flex h-[92dvh] max-h-[92dvh] w-[96vw] max-w-5xl flex-col gap-0 p-0 max-sm:h-[100dvh] max-sm:max-h-[100dvh] max-sm:rounded-none">
              <DialogHeader className="shrink-0 border-b border-admin-border px-4 py-3">
                <DialogTitle>{ajusteAberto?.titulo}</DialogTitle>
              </DialogHeader>
              {ajusteAberto && (
                <iframe
                  key={ajusteAberto.url}
                  src={ajusteAberto.url}
                  title={ajusteAberto.titulo}
                  className="min-h-0 flex-1 border-0"
                />
              )}
            </DialogContent>
          </Dialog>
          {chaveImpressao}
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
          <section
            ref={secaoAtencao}
            aria-label="Precisa de atenção"
            className={cn("flex flex-wrap items-center gap-x-4 gap-y-1 rounded-lg px-4 py-1", soPerto ? "bg-sit-pendente-suave text-sit-pendente" : "bg-sit-erro-suave text-sit-erro")}
          >
            <h2 className="flex min-h-9 items-center gap-2 text-sm font-extrabold">
              <AlertTriangle className="size-5 shrink-0" /> {resumoAtencao}
            </h2>
            <ul className="flex w-full min-w-0 flex-col md:max-h-24 md:w-auto md:flex-row md:flex-wrap md:gap-x-4 md:overflow-y-auto">
              {atencao.map((a) => {
                const p = pedidos.find((x) => x.id === a.pedidoId);
                if (!p) return null;
                return (
                  <li key={`${a.tipo}:${a.pedidoId}`} className="min-w-0">
                    <button type="button" onClick={() => abrir(a.pedidoId)} className="inline-flex min-h-11 items-center gap-1.5 text-left text-xs font-semibold underline underline-offset-2 md:min-h-9">
                      <ChannelLogo origem={origemExibida(p)} altura={14} />
                      <span>{codigoPedido(p)}: {a.motivo}</span>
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
                      <span className="min-w-0 flex-1 break-words">{p.cliente_nome}</span>
                      <span className={cn("text-xs font-extrabold", etapa === "novos" ? "text-titulo" : COR_SITUACAO[situacaoDoPedido(p)])}>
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
              <Button variant="outline" className="h-11" onClick={sairDoBalcao}>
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
                <span className="tabular-nums text-titulo">{codigoPedido(aberto)}</span> {aberto.cliente_nome}
              </DialogTitle>
              <DialogDescription className="sr-only">Detalhes do pedido</DialogDescription>
            </DialogHeader>

            <div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-4 sm:p-5">
            {disputaDoPedido(aberto) && (
              <div className="space-y-3 rounded-lg border border-sit-erro bg-sit-erro-suave p-4">
                <p className="flex items-center gap-2 text-sm font-extrabold text-sit-erro">
                  <AlertTriangle className="size-4" /> <ChannelLogo origem={aberto.origem} altura={16} />
                  {disputaDoPedido(aberto)!.itens?.length ? "O cliente pediu para cancelar parte deste pedido" : "O cliente pediu para cancelar este pedido"}
                </p>
                {!!disputaDoPedido(aberto)!.itens?.length && (
                  <ul className="list-disc space-y-0.5 pl-5 text-sm">
                    {disputaDoPedido(aberto)!.itens!.map((item, i) => (
                      <li key={i}>
                        {item.quantidade}× {item.nome}
                        {item.motivo ? ` — ${item.motivo}` : ""}
                      </li>
                    ))}
                  </ul>
                )}
                {disputaDoPedido(aberto)!.mensagem && <p className="text-sm">&ldquo;{disputaDoPedido(aberto)!.mensagem}&rdquo;</p>}
                <p className="text-sm font-semibold">
                  Responda em <Contagem expiraEm={disputaDoPedido(aberto)!.expira_em} />
                  {disputaDoPedido(aberto)!.acao_timeout ? ` — sem resposta, o iFood ${rotuloTimeout(disputaDoPedido(aberto)!.acao_timeout!)}` : ""}
                </p>
                <div className="flex flex-wrap gap-2">
                  <Button
                    variant="destructive"
                    className="h-11"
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
                      <X /> {etapaDoPedido(aberto) === "novos" ? "Recusar pedido" : "Cancelar pedido"}
                    </Button>
                  )}
                  <Button variant="outline" className="h-11" onClick={() => setPrevia(aberto)}>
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
            <DialogTitle className="flex items-center gap-2"><ChannelLogo origem="ifood" altura={20} /> Recusar o cancelamento?</DialogTitle>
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
            <DialogTitle className="flex items-center gap-2">
              {cancelando && <ChannelLogo origem={origemExibida(cancelando)} altura={20} />}
              <span>{recusaDeNovo ? "Recusar" : "Cancelar"} pedido {cancelando ? codigoPedido(cancelando) : ""}?</span>
            </DialogTitle>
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
                    className="mt-0.5 accent-navy"
                  />
                  <span>{m.descricao || m.codigo}</span>
                </label>
              ))}
            </fieldset>
          )}
          {!cancelandoIfood && (
            <label className="block text-sm font-semibold text-admin-foreground">
              Por que está cancelando?
              <textarea value={motivoLivre} onChange={(e) => setMotivoLivre(e.target.value)} maxLength={300} rows={2} className="mt-1 w-full rounded-md border border-admin-input bg-admin-card px-3 py-2 text-base font-normal md:text-sm" />
            </label>
          )}
          {cancelando?.origem === "proprio" && cancelando.pagamento_gateway === "mercado_pago" && cancelando.status !== "aguardando_pagamento" && (
            <p role="alert" className="rounded-md border border-admin-destructive px-3 py-2 text-sm font-semibold text-admin-destructive">
              Este pedido foi pago: devolva {formatMoney(cancelando.valor_total)} no Mercado Pago. O TeiFood não devolve sozinho. O estorno fica pendente em Estoque até você confirmar.
            </p>
          )}
          <p className="text-xs text-admin-muted-foreground">Se este pedido já tem nota fiscal, cancele a nota em Fiscal (só até 30 minutos).</p>
          <DialogFooter className="gap-2">
            <Button variant="outline" className="h-11" onClick={() => setCancelando(null)}>
              {recusaDeNovo ? "Voltar" : "Manter pedido"}
            </Button>
            <Button
              variant="destructive"
                    className="h-11"
              disabled={(!cancelandoIfood && !motivoLivre.trim()) || cancelandoOcupado || (cancelandoEntrega && motivosIfood === null) || ((cancelandoIfood || (cancelandoEntrega && !!motivosIfood?.length)) && !motivoEscolhido)}
              onClick={confirmarCancelamento}
            >
              {recusaDeNovo ? "Recusar pedido" : "Cancelar pedido"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <PreviaComandaDialog pedido={previa} nomeLoja={nomeLoja} onFechar={() => setPrevia(null)} />
    </AppShell>
  );
}
