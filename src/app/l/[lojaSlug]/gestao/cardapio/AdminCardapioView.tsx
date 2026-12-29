"use client";

// Visual novo (portado do protótipo Lovable "TeiFood", ver CLAUDE.md).
// Props inalteradas em relação à versão antiga (PhoneShell): continua
// recebendo dado real via AdminCardapioSupabase, ou mock via
// AdminCardapioMock, sem precisar mexer nesses dois wrappers.
import { ChannelLogo } from "@/components/admin/teifood/origem-badge";
import { useToast } from "@/components/ui/toast/toast-context";
import { useGestao } from "@/components/admin/teifood/gestao-context";
import { useEffect, useId, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { useParams, useSearchParams } from "next/navigation";
import { ArrowDown, ArrowUp, Boxes, Camera, ChevronDown, Copy, Eye, Layers, MoreHorizontal, Pencil, Plus, Send, Sparkles, Trash2, Upload, UploadCloud } from "lucide-react";
import { EstoqueProduto } from "@/components/admin/estoque/EstoqueProduto";
import { SeloSituacao } from "@/components/admin/estoque/SeloSituacao";
import { FichaTecnica } from "@/components/admin/insumos/FichaTecnica";
import type { DadosInsumos } from "@/lib/insumos/tipos";
import { semIngredienteParaVender } from "@/lib/insumos/disponibilidade";
import type { DadosEstoque, ProdutoEstoque } from "@/lib/estoque/tipos";
import { AppShell } from "@/components/admin/teifood/app-shell";
import { ConfirmarExclusao } from "@/components/admin/teifood/confirmar-exclusao";
import { Chips } from "@/components/admin/estoque/Chips";
import { Abas, EmptyState, FUNDO_SITUACAO, PageHeader, Panel, SearchBox, Segmented } from "@/components/admin/teifood/shared";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/shadcn/dropdown-menu";
import { Textarea } from "@/components/ui/shadcn/textarea";
import { Button } from "@/components/ui/shadcn/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/shadcn/dialog";
import { Input } from "@/components/ui/shadcn/input";
import { Switch } from "@/components/ui/shadcn/switch";
import { formatMoney } from "@/lib/format";
import { numeroDigitado } from "@/lib/numero";
import { lerCsvComCabecalho } from "@/lib/csv";
import { cn } from "@/lib/cn";
import type { Produto } from "@/lib/types";
import { paraRascunho, validarGrupos, type GrupoRascunho } from "@/lib/complementos";
import { custoDaFicha, linhasDoTamanho } from "@/lib/insumos/calculo";
import { ComplementosEditor } from "./ComplementosEditor";
import { nomeRepetido } from "@/lib/duplicados";
import { moverNaLista, ordenarCategorias, ordenarProdutosDaCategoria, reindexarOrdem } from "@/lib/cardapio/ordenar";
import { DialogoCardapioIfood, DialogoEnviarIfood, DialogoEnviarTodos, DialogoLoteIfood } from "./IfoodCardapio";

const categorias = ["Lanches", "Pratos", "Espetinhos", "Porções", "Bebidas", "Sobremesas", "Promoções"];

export interface NovoProdutoInput {
  nome: string;
  categoria: string;
  preco: number;
  descricao: string;
  imagemArquivo: File | null;
  /** foto por link em vez de upload; ignorado se imagemArquivo também vier preenchido */
  imagemUrl?: string | null;
  tamanhos: { nome: string; preco: number }[];
  /** push "Novidade no cardápio" pros clientes; desligado por padrão */
  avisarClientes: boolean;
  // presente só quando o editor de complementos está disponível
  grupos?: GrupoRascunho[];
}

export interface EdicaoProdutoInput {
  nome: string;
  categoria: string;
  descricao: string;
  // só produtos sem tamanhos; com tamanhos o preço fica em cada tamanho
  preco?: number;
  // só produtos com tamanhos: nome/preço de cada um (sem `id` = tamanho novo)
  tamanhos?: { id?: string; nome: string; preco: number }[];
  imagemArquivo: File | null;
  /** foto por link em vez de upload; ignorado se imagemArquivo também vier preenchido */
  imagemUrl?: string | null;
  // presente só quando o editor de complementos está disponível
  grupos?: GrupoRascunho[];
}

interface TamanhoRascunho {
  nome: string;
  preco: string;
}

interface TamanhoEdicao extends TamanhoRascunho {
  id?: string;
}

// Em promoção o admin recebe `preco` já com desconto; o que o lojista edita e vê aqui é o preço BASE.
const precoBase = (x: { preco: number; preco_original?: number }) => x.preco_original ?? x.preco;
const emPromocao = (p: Produto) => p.preco_original != null || p.tamanhos.some((t) => t.preco_original != null);
const precisaRepor = (e: ProdutoEstoque | undefined) => !!e?.ativo && !["ok", "insuficiente"].includes(e.previsao.situacao);

type FiltroSituacao = "todos" | "disponiveis" | "pausados" | "estoque" | "rascunhos" | "semfoto";

const rotuloCampo = "mb-1.5 block text-xs font-bold text-admin-muted-foreground";
// editor de produto: painel lateral largo no computador, tela cheia no celular
const PAINEL =
  "mv-gaveta left-auto right-0 top-0 flex h-dvh max-h-dvh w-full max-w-2xl translate-x-0 translate-y-0 flex-col gap-0 overflow-hidden rounded-none p-0 sm:rounded-l-2xl max-sm:top-0 max-sm:h-dvh max-sm:max-h-dvh max-sm:rounded-none max-sm:pb-0";
const CORPO = "min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-4 py-4 sm:px-6";
const RODAPE = "flex flex-wrap items-center justify-end gap-2 border-t border-admin-border bg-admin-card px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-6";

type AbaEditor = "basico" | "preco" | "estoque" | "canais";

function Erro({ children }: { children: string | null }) {
  return children ? (
    <p role="alert" className="text-sm font-medium text-admin-destructive">
      {children}
    </p>
  ) : null;
}

function Selo({ cor, children }: { cor: string; children: ReactNode }) {
  return <span className={cn("inline-flex items-center gap-1 whitespace-nowrap rounded-[5px] px-2 py-1 text-xs font-bold", cor)}>{children}</span>;
}

// tabela no computador (lg); abaixo disso cada produto vira um cartão com o rótulo de cada campo
const COLUNAS = "lg:grid lg:grid-cols-[minmax(0,1fr)_6.5rem_10rem_5.5rem_2.75rem] xl:grid-cols-[minmax(0,1fr)_8rem_12rem_6rem_2.75rem] lg:items-center lg:gap-3 lg:px-4";
// sem nenhum selo pra mostrar, a coluna Status não aparece
const COLUNAS_SEM_STATUS = "lg:grid lg:grid-cols-[minmax(0,1fr)_6.5rem_5.5rem_2.75rem] xl:grid-cols-[minmax(0,1fr)_8rem_6rem_2.75rem] lg:items-center lg:gap-3 lg:px-4";
const CELULA = "flex min-w-0 items-center justify-between gap-3 py-1.5 lg:block lg:py-0";

function Rotulo({ children }: { children: string }) {
  return <span className="flex-none text-xs text-admin-muted-foreground lg:hidden">{children}</span>;
}

/** Aba "Básico": mesma no cadastro e na edição. */
function CamposBasicos({
  foto, onFoto, urlFoto, onUrlFoto, nome, onNome, categoria, onCategoria, categoriasSugeridas, descricao, onDescricao, inputRef, preco,
}: {
  foto: string | null;
  onFoto: (f: File | null) => void;
  /** link externo da foto, alternativa ao upload (ex.: foto que já está noutro sistema) */
  urlFoto?: string;
  onUrlFoto?: (v: string) => void;
  nome: string;
  onNome: (v: string) => void;
  categoria: string;
  onCategoria: (v: string) => void;
  categoriasSugeridas: string[];
  descricao: string;
  onDescricao: (v: string) => void;
  inputRef?: React.Ref<HTMLInputElement>;
  /** campo de preço, ao lado da categoria */
  preco?: ReactNode;
}) {
  const id = useId();
  return (
    <div className="grid gap-4">
      <label className="relative flex h-44 cursor-pointer items-center justify-center overflow-hidden rounded-2xl bg-admin-muted text-admin-muted-foreground focus-within:ring-2 focus-within:ring-admin-ring sm:h-52">
        {foto ? (
          // eslint-disable-next-line @next/next/no-img-element -- prévia local (blob:) ou lista admin
          <img src={foto} alt="Foto do produto" className="h-full w-full object-cover" />
        ) : (
          <UploadCloud className="size-8" />
        )}
        <span className="absolute bottom-3 left-3 flex min-h-11 items-center rounded-full bg-admin-card px-4 text-sm font-bold text-admin-foreground shadow">
          {foto ? "Trocar foto" : "Escolher foto"}
        </span>
        <input ref={inputRef} type="file" accept="image/*" className="sr-only" onChange={(e) => onFoto(e.target.files?.[0] ?? null)} />
      </label>
      {onUrlFoto && (
        <div>
          <label htmlFor={`${id}-foto-url`} className={rotuloCampo}>Ou cole o link da foto (opcional)</label>
          <Input id={`${id}-foto-url`} type="url" value={urlFoto ?? ""} onChange={(e) => onUrlFoto(e.target.value)} placeholder="https://..." />
        </div>
      )}
      <div>
        <label htmlFor={`${id}-nome`} className={rotuloCampo}>Nome do produto</label>
        <Input id={`${id}-nome`} value={nome} onChange={(e) => onNome(e.target.value)} placeholder="Ex: Burger Vegano" />
      </div>
      <div>
        <label htmlFor={`${id}-descricao`} className={rotuloCampo}>Descrição (opcional)</label>
        <Textarea id={`${id}-descricao`} value={descricao} onChange={(e) => onDescricao(e.target.value)} rows={3} placeholder="Ex: Pão brioche, queijo cheddar e molho da casa" className="resize-none" />
      </div>
      <div className={cn("grid gap-4", !!preco && "grid-cols-2")}>
        <div>
          <label htmlFor={`${id}-categoria`} className={rotuloCampo}>Categoria</label>
          <Input id={`${id}-categoria`} list={`${id}-lista`} value={categoria} onChange={(e) => onCategoria(e.target.value)} placeholder="Escolha ou digite uma nova" />
          <datalist id={`${id}-lista`}>
            {categoriasSugeridas.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
        </div>
        {preco}
      </div>
    </div>
  );
}

const cartaoEditor = "rounded-2xl border border-admin-border p-4";

/** Só leitura: onde o produto está à venda hoje. `ifood` null = sem iFood na loja. */
function OndeVende({ cardapio, ifood }: { cardapio: boolean; ifood: boolean | null }) {
  // do iFood só sabemos se o produto foi enviado; pausa e preço de lá não ficam aqui
  const linhas = [
    { nome: "Cardápio digital", ligado: cardapio, estado: cardapio ? "À venda" : "Fora" },
    ...(ifood === null ? [] : [{ nome: "iFood", ligado: ifood, estado: ifood ? "No iFood" : "Ainda não enviado" }]),
  ];
  return (
    <section className={cartaoEditor}>
      <h3 className="text-base font-extrabold">Onde vende</h3>
      <ul className="mt-1 divide-y divide-admin-border">
        {linhas.map((l) => (
          <li key={l.nome} className="flex min-h-11 items-center justify-between gap-3 text-sm font-bold">
            {l.nome}
            <Selo cor={l.ligado ? FUNDO_SITUACAO.pronto : FUNDO_SITUACAO.concluido}>{l.estado}</Selo>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Custo da ficha técnica base e margem sobre o preço digitado. Custo ausente nunca vira zero. */
function CustoMargem({ dados, produtoId, preco, emOferta, onVerFicha }: { dados: DadosInsumos; produtoId: string; preco: number | null; emOferta: boolean; onVerFicha: () => void }) {
  const linhas = linhasDoTamanho(dados.produtos.find((p) => p.id === produtoId)?.linhas ?? [], null);
  const custo = custoDaFicha(linhas, new Map(dados.ingredientes.map((i) => [i.id, i])));
  const completo = linhas.length > 0 && custo.semCusto.length === 0;
  const margem = completo && preco && preco > 0 ? Math.round(((preco - custo.centavos / 100) / preco) * 100) : null;
  return (
    <section className={cartaoEditor}>
      <h3 className="text-base font-extrabold">Custo e margem</h3>
      <dl className="mt-1 divide-y divide-admin-border text-sm">
        <div className="flex min-h-11 items-center justify-between gap-3">
          <dt className="font-bold">Custo da ficha</dt>
          <dd className="font-extrabold tabular-nums">{linhas.length === 0 ? "Sem ficha" : completo ? formatMoney(custo.centavos / 100) : "Falta custo"}</dd>
        </div>
        {margem !== null && (
          <div className="flex min-h-11 items-center justify-between gap-3">
            <dt className="font-bold">{emOferta ? "Margem no preço normal" : "Margem antes de taxas e entrega"}</dt>
            <dd className={cn("font-extrabold tabular-nums", margem < 0 && "text-admin-destructive")}>{margem}%</dd>
          </div>
        )}
      </dl>
      <Button type="button" variant="outline" className="mt-3 h-11 w-full rounded-full" onClick={onVerFicha}>
        {linhas.length === 0 ? "Montar ficha" : "Ver ficha completa"}
      </Button>
    </section>
  );
}

/** Nome e preço de cada tamanho, lado a lado. */
function LinhaTamanho({ nome, preco, onNome, onPreco, onRemover, precoDesabilitado }: { nome: string; preco: string; onNome: (v: string) => void; onPreco: (v: string) => void; onRemover?: () => void; precoDesabilitado?: boolean }) {
  return (
    <div className="flex items-center gap-2">
      <Input aria-label="Nome do tamanho" value={nome} onChange={(e) => onNome(e.target.value)} placeholder="Nome (P, M, G...)" className="w-28 flex-none" />
      <Input aria-label="Preço do tamanho" type="text" inputMode="decimal" value={preco} onChange={(e) => onPreco(e.target.value)} placeholder="Preço (R$)" className="min-w-0 flex-1" disabled={precoDesabilitado} />
      {onRemover ? (
        <Button type="button" variant="ghost" size="icon" aria-label="Remover tamanho" className="size-11 flex-none text-admin-destructive" onClick={onRemover}>
          <Trash2 className="size-4" />
        </Button>
      ) : (
        <span className="size-11 flex-none" aria-hidden />
      )}
    </div>
  );
}

export function AdminCardapioView({
  nomeLoja,
  produtos,
  vendasPorProduto = {},
  onAdicionar,
  onToggleDisponivel,
  onDuplicar,
  onRemover,
  onEditar,
  onPublicar,
  comComplementos = false,
  enviando = false,
  estoque,
  insumos,
  ifood,
  onMoverProduto,
  onMoverCategoria,
  ordemCategorias = null,
  onImportarFotos,
}: {
  // presente só quando o módulo Catalog está ligado e há conta do iFood conectada
  ifood?: { lojaId: string; vinculados: string[]; aoConcluir: (produtoId: string, mensagem: string) => void; aoVincular: (produtoId: string) => void };
  estoque?: DadosEstoque;
  insumos?: DadosInsumos;
  nomeLoja: string;
  produtos: Produto[];
  // total vendido por produto (id -> quantidade), usado só pra ordenar a lista
  vendasPorProduto?: Record<string, number>;
  // devolve a mensagem de erro quando não gravou: o formulário fica aberto e preenchido
  onAdicionar: (input: NovoProdutoInput) => void | Promise<string | null>;
  onToggleDisponivel: (id: string) => void;
  // opcional: sem ele (modo mock) o item "Duplicar" não aparece
  onDuplicar?: (id: string) => void;
  onRemover: (id: string) => void;
  // opcional: sem ele (modo mock) o lápis de edição não aparece
  onEditar?: (id: string, input: EdicaoProdutoInput) => void;
  // publica um rascunho importado do iFood (sem ele o botão não aparece)
  onPublicar?: (id: string) => void;
  // liga o editor de complementos no diálogo de edição
  comComplementos?: boolean;
  enviando?: boolean;
  // opcionais: sem eles (modo mock) os botões de mover pra cima/baixo não aparecem
  onMoverProduto?: (itens: { id: string; ordem: number }[]) => void;
  onMoverCategoria?: (ordem: string[]) => void;
  ordemCategorias?: string[] | null;
  // opcional: sem ele (modo mock) o botão "Importar fotos" não aparece
  onImportarFotos?: (arquivos: File[]) => Promise<{ casados: { arquivo: string; produto: string }[]; naoCasados: string[] }>;
}) {
  const { lojaSlug } = useParams<{ lojaSlug: string }>();
  const [modalAberto, setModalAberto] = useState(false);
  const [importandoCsv, setImportandoCsv] = useState(false);
  const [importandoFotos, setImportandoFotos] = useState(false);
  const [relatorioFotos, setRelatorioFotos] = useState<{ casados: { arquivo: string; produto: string }[]; naoCasados: string[] } | null>(null);
  const inputFotosLoteRef = useRef<HTMLInputElement>(null);
  const inputCsvProdutosRef = useRef<HTMLInputElement>(null);
  const [ifoodEnviar, setIfoodEnviar] = useState<Produto | null>(null);
  const [ifoodLote, setIfoodLote] = useState(false);
  const [ifoodVer, setIfoodVer] = useState(false);
  const [ifoodTodos, setIfoodTodos] = useState(false);
  const [nome, setNome] = useState("");
  const [categoria, setCategoria] = useState(categorias[0]);
  const [preco, setPreco] = useState("");
  const [descricao, setDescricao] = useState("");
  const [imagemArquivo, setImagemArquivo] = useState<File | null>(null);
  const [imagemUrl, setImagemUrl] = useState("");
  const [temTamanhos, setTemTamanhos] = useState(false);
  const [tamanhos, setTamanhos] = useState<TamanhoRascunho[]>([
    { nome: "P", preco: "" },
    { nome: "G", preco: "" },
  ]);
  const [novosGrupos, setNovosGrupos] = useState<GrupoRascunho[]>([]);
  const [erroNovosComplementos, setErroNovosComplementos] = useState<string | null>(null);
  const [editando, setEditando] = useState<Produto | null>(null);
  const [editNome, setEditNome] = useState("");
  const [editPreco, setEditPreco] = useState("");
  const [editCategoria, setEditCategoria] = useState("");
  const [editDescricao, setEditDescricao] = useState("");
  const [editImagem, setEditImagem] = useState<File | null>(null);
  const [editImagemUrlLink, setEditImagemUrlLink] = useState("");
  const [aba, setAba] = useState<AbaEditor>("basico");
  const [abaNovo, setAbaNovo] = useState<"basico" | "preco">("basico");
  const [subEstoque, setSubEstoque] = useState<"Unidades prontas" | "Ficha técnica">("Unidades prontas");
  const [original, setOriginal] = useState("");
  const [recolhidas, setRecolhidas] = useState<Set<string>>(new Set());
  const faltaIngrediente = useMemo(() => (insumos ? semIngredienteParaVender(insumos) : new Set<string>()), [insumos]);
  const estoquePorId = useMemo(() => new Map((estoque?.produtos ?? []).map((e) => [e.produtoId, e])), [estoque]);
  const [editGrupos, setEditGrupos] = useState<GrupoRascunho[]>([]);
  const [editTamanhos, setEditTamanhos] = useState<TamanhoEdicao[]>([]);
  const [erroComplementos, setErroComplementos] = useState<string | null>(null);
  const [removendo, setRemovendo] = useState<Produto | null>(null);
  const [erroTamanhos, setErroTamanhos] = useState<string | null>(null);
  const [erroCadastro, setErroCadastro] = useState<string | null>(null);
  const [erroEdicao, setErroEdicao] = useState<string | null>(null);
  // ?q= vem da busca Ctrl+K
  const q = useSearchParams().get("q") ?? "";
  const [busca, setBusca] = useState(q);
  const [qVisto, setQVisto] = useState(q);
  if (qVisto !== q) {
    setQVisto(q);
    setBusca(q);
  }
  const [filtroCategoria, setFiltroCategoria] = useState("Todas");
  const [situacao, setSituacao] = useState<FiltroSituacao>("todos");
  const inputArquivoRef = useRef<HTMLInputElement>(null);
  const [avisarClientes, setAvisarClientes] = useState(false);
  const gestao = useGestao();
  const temAssistente = gestao?.temAssistente;
  // atendente não cadastra produto nem muda preço (travado no banco também, ver CLAUDE.md)
  const souAtendente = gestao?.papel === "atendente";
  const { mostrarToast } = useToast();
  const inputFotoIaRef = useRef<HTMLInputElement>(null);
  const [analisandoFoto, setAnalisandoFoto] = useState(false);

  async function analisarFotoProduto(arquivo: File) {
    setAnalisandoFoto(true);
    try {
      const form = new FormData();
      form.append("slug", lojaSlug);
      form.append("foto", arquivo);
      const r = await fetch("/api/assistente/foto-produto", { method: "POST", body: form });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error ?? "Não consegui olhar a foto agora.");
      setNome(d.nome);
      if (d.categoria) setCategoria(d.categoria);
      setDescricao(d.descricao ?? "");
      if (d.preco_sugerido && !temTamanhos) setPreco(String(d.preco_sugerido));
      setImagemArquivo(arquivo);
      mostrarToast("Preenchi com o que vi na foto. Confira antes de cadastrar.");
    } catch (e) {
      mostrarToast(e instanceof Error ? e.message : "Não consegui olhar a foto agora.", "erro");
    } finally {
      setAnalisandoFoto(false);
    }
  }

  const preview = useMemo(() => (imagemArquivo ? URL.createObjectURL(imagemArquivo) : imagemUrl.trim() || null), [imagemArquivo, imagemUrl]);
  useEffect(() => {
    return () => {
      if (preview) URL.revokeObjectURL(preview);
    };
  }, [preview]);
  const editImagemUrl = useMemo(() => (editImagem ? URL.createObjectURL(editImagem) : null), [editImagem]);
  useEffect(() => {
    return () => {
      if (editImagemUrl) URL.revokeObjectURL(editImagemUrl);
    };
  }, [editImagemUrl]);

  const tamanhosValidos = tamanhos
    .map((t) => ({ nome: t.nome.trim(), preco: numeroDigitado(t.preco) }))
    .filter((t) => t.nome && t.preco >= 0);

  function atualizarTamanho(indice: number, campo: keyof TamanhoRascunho, valor: string) {
    setTamanhos((atual) => atual.map((t, i) => (i === indice ? { ...t, [campo]: valor } : t)));
  }

  function removerLinhaTamanho(indice: number) {
    setTamanhos((atual) => atual.filter((_, i) => i !== indice));
  }

  // retrato do que está no formulário, pra avisar antes de fechar com alteração não salva
  const retrato = (nome: string, preco: string, categoria: string, descricao: string, tamanhos: TamanhoEdicao[], grupos: GrupoRascunho[]) =>
    JSON.stringify([nome, preco, categoria, descricao, tamanhos, grupos]);
  const alterado = !!editando && (!!editImagem || retrato(editNome, editPreco, editCategoria, editDescricao, editTamanhos, editGrupos) !== original);

  function fecharEdicao() {
    if (alterado && !window.confirm("Descartar as alterações não salvas?")) return;
    setEditando(null);
  }

  function iniciarEdicao(p: Produto, abaInicial: AbaEditor = "basico") {
    setAba(abaInicial);
    setSubEstoque(insumos?.produtos.some((x) => x.id === p.id && x.modo === "ficha") ? "Ficha técnica" : "Unidades prontas");
    setOriginal(retrato(p.nome, String(precoBase(p)), p.categoria ?? categorias[0], p.descricao ?? "", p.tamanhos.map((t) => ({ id: t.id, nome: t.nome, preco: String(precoBase(t)) })), paraRascunho(p.grupos ?? [])));
    setEditando(p);
    setEditNome(p.nome);
    setEditPreco(String(precoBase(p)));
    setEditTamanhos(p.tamanhos.map((t) => ({ id: t.id, nome: t.nome, preco: String(precoBase(t)) })));
    setEditCategoria(p.categoria ?? categorias[0]);
    setEditDescricao(p.descricao ?? "");
    setEditImagem(null);
    setEditImagemUrlLink("");
    setEditGrupos(paraRascunho(p.grupos ?? []));
    setErroComplementos(null);
    setErroTamanhos(null);
    setErroEdicao(null);
  }

  function salvarEdicao() {
    if (!editando) return;
    const nomeLimpo = editNome.trim();
    const precoNum = numeroDigitado(editPreco);
    const semTamanhos = editando.tamanhos.length === 0;
    const problemaDados = !nomeLimpo ? "Informe o nome do produto." : semTamanhos && !(precoNum >= 0) ? "Informe um preço válido." : null;
    setErroEdicao(problemaDados);
    if (problemaDados) {
      setAba("basico");
      return;
    }
    const tamanhosEditados = editTamanhos.map((t) => ({ ...(t.id ? { id: t.id } : {}), nome: t.nome.trim(), preco: numeroDigitado(t.preco) }));
    if (!semTamanhos && nomeRepetido(tamanhosEditados.map((t) => t.nome))) {
      setErroComplementos(null);
      setErroTamanhos("Há dois tamanhos com o mesmo nome.");
      setAba("preco");
      return;
    }
    if (!semTamanhos && tamanhosEditados.some((t) => !t.nome || !(t.preco >= 0))) {
      setErroComplementos(null);
      setErroTamanhos("Cada tamanho precisa de nome e preço válido.");
      setAba("preco");
      return;
    }
    setErroTamanhos(null);
    if (nomeLimpo !== editando.nome && nomeRepetido([nomeLimpo, ...produtos.filter((p) => p.id !== editando.id).map((p) => p.nome)], nomeLimpo) && !window.confirm(`Já existe um produto chamado "${nomeLimpo}". Salvar mesmo assim?`)) return;
    if (comComplementos) {
      const problema = validarGrupos(editGrupos);
      if (problema) {
        setErroComplementos(problema);
        setAba("preco");
        return;
      }
    }
    onEditar?.(editando.id, {
      nome: nomeLimpo,
      categoria: editCategoria.trim() || categorias[0],
      descricao: editDescricao,
      ...(semTamanhos ? { preco: precoNum } : { tamanhos: tamanhosEditados }),
      imagemArquivo: editImagem,
      imagemUrl: editImagemUrlLink.trim() || null,
      ...(comComplementos ? { grupos: editGrupos } : {}),
    });
    setEditando(null);
  }

  // categorias padrão + as que já existem nos produtos (o lojista pode digitar uma nova)
  const todasCategorias = useMemo(
    () => [...new Set([...categorias, ...produtos.map((p) => p.categoria).filter((c): c is string => !!c)])],
    [produtos],
  );
  const contagemSituacao = useMemo(
    () => ({
      todos: produtos.length,
      disponiveis: produtos.filter((p) => p.disponivel_hoje && !p.rascunho).length,
      pausados: produtos.filter((p) => !p.disponivel_hoje && !p.rascunho).length,
      estoque: produtos.filter((p) => precisaRepor(estoquePorId.get(p.id))).length,
      rascunhos: produtos.filter((p) => p.rascunho).length,
      semfoto: produtos.filter((p) => !p.imagem_url && !p.rascunho).length,
    }),
    [produtos, estoquePorId],
  );
  const visiveis = useMemo(() => {
    const q = busca.trim().toLowerCase();
    return produtos
      .filter((p) => {
        if (filtroCategoria !== "Todas" && p.categoria !== filtroCategoria) return false;
        if (q && !p.nome.toLowerCase().includes(q)) return false;
        if (situacao === "disponiveis") return p.disponivel_hoje && !p.rascunho;
        if (situacao === "pausados") return !p.disponivel_hoje && !p.rascunho;
        if (situacao === "estoque") return precisaRepor(estoquePorId.get(p.id));
        if (situacao === "rascunhos") return !!p.rascunho;
        if (situacao === "semfoto") return !p.imagem_url && !p.rascunho;
        return true;
      });
  }, [produtos, busca, filtroCategoria, situacao, estoquePorId]);

  // agrupa por categoria (ordem: a que o lojista escolheu, senão padrão + criação); dentro de
  // cada uma, ordem manual do lojista primeiro, depois os demais por mais vendido (ver ordenar.ts)
  const porCategoria = useMemo(() => {
    const mapa = new Map<string, Produto[]>();
    for (const p of visiveis) {
      const c = p.categoria?.trim() || "Sem categoria";
      mapa.set(c, [...(mapa.get(c) ?? []), p]);
    }
    const nomesPadrao = [...todasCategorias, "Sem categoria"].filter((c) => mapa.has(c));
    const nomesOrdenados = ordenarCategorias(nomesPadrao, ordemCategorias);
    return nomesOrdenados.map(
      (nome) => [nome, ordenarProdutosDaCategoria(mapa.get(nome)!, vendasPorProduto)] as [string, Produto[]],
    );
  }, [visiveis, todasCategorias, ordemCategorias, vendasPorProduto]);

  function moverProdutoNaCategoria(categoria: string, indice: number, direcao: "cima" | "baixo") {
    const lista = porCategoria.find(([c]) => c === categoria)?.[1];
    if (!lista) return;
    onMoverProduto?.(reindexarOrdem(moverNaLista(lista, indice, direcao)));
  }

  function moverCategoria(indice: number, direcao: "cima" | "baixo") {
    const nomes = porCategoria.map(([c]) => c);
    onMoverCategoria?.(moverNaLista(nomes, indice, direcao));
  }

  // mover categoria/produto reindexa a lista inteira daquele grupo: só faz sentido
  // (e só aparece) na visão sem filtro, senão a reindexação ignoraria o que está escondido
  const podeReordenar = !busca.trim() && filtroCategoria === "Todas" && situacao === "todos";

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    // os "P"/"G" sugeridos sem preço são ignorados; preço errado ou tamanho com nome próprio sem preço, não
    const tamanhoRuim = tamanhos.some((t) =>
      t.preco.trim() ? !t.nome.trim() || !(numeroDigitado(t.preco) >= 0) : !["", "P", "G"].includes(t.nome.trim()),
    );
    const problemaDados = !nome.trim()
      ? "Informe o nome do produto."
      : temTamanhos
        ? tamanhoRuim || tamanhosValidos.length === 0
          ? "Cada tamanho precisa de nome e preço válido."
          : nomeRepetido(tamanhosValidos.map((t) => t.nome))
            ? "Há dois tamanhos com o mesmo nome."
            : null
        : !(numeroDigitado(preco) >= 0)
          ? "Informe um preço válido."
          : null;
    setErroCadastro(problemaDados);
    if (problemaDados) {
      setAbaNovo(!nome.trim() ? "basico" : "preco");
      return;
    }

    if (comComplementos) {
      const problema = validarGrupos(novosGrupos);
      if (problema) {
        setErroNovosComplementos(problema);
        setAbaNovo("preco");
        return;
      }
    }

    if (nomeRepetido([nome, ...produtos.map((p) => p.nome)], nome) && !window.confirm(`Já existe um produto chamado "${nome.trim()}". Cadastrar mesmo assim?`)) return;

    const erro = await onAdicionar({
      nome: nome.trim(),
      categoria,
      preco: numeroDigitado(preco),
      descricao,
      imagemArquivo,
      imagemUrl: imagemUrl.trim() || null,
      tamanhos: temTamanhos ? tamanhosValidos : [],
      avisarClientes,
      ...(comComplementos ? { grupos: novosGrupos } : {}),
    });
    if (erro) {
      setErroCadastro(erro);
      return;
    }
    setNovosGrupos([]);
    setErroNovosComplementos(null);
    setNome("");
    setPreco("");
    setDescricao("");
    setImagemArquivo(null);
    setImagemUrl("");
    try {
      localStorage.removeItem(chaveRascunhoNovo);
    } catch {
      /* localStorage indisponível: tudo bem, o rascunho só fica obsoleto */
    }
    setTemTamanhos(false);
    setTamanhos([{ nome: "P", preco: "" }, { nome: "G", preco: "" }]);
    if (inputArquivoRef.current) inputArquivoRef.current.value = "";
    setModalAberto(false);
  }

  // Importação em lote (item 4 do relatório de limitações da migração BigDim->TeiFood,
  // 29/12/2026): CSV com cabeçalho nome/categoria/preco/descricao. Só os campos básicos —
  // tamanhos, complementos e foto continuam a cargo do lojista depois (abrir Editar). Produto
  // com nome repetido é ignorado (mesma regra do cadastro manual, pra não duplicar sem querer).
  async function importarCsv(arquivo: File) {
    const linhas = lerCsvComCabecalho(await arquivo.text(), {
      nome: ["nome", "produto"],
      categoria: ["categoria"],
      preco: ["preco", "preço", "valor"],
      descricao: ["descricao", "descrição"],
    }).filter((l) => l.nome.trim());
    if (linhas.length === 0) return mostrarToast("Nenhuma linha com nome encontrada no arquivo.", "erro");

    const nomesExistentes = new Set(produtos.map((p) => p.nome.trim().toLowerCase()));
    let ok = 0;
    let ignorados = 0;
    let falhas = 0;
    setImportandoCsv(true);
    try {
      for (const l of linhas) {
        const chave = l.nome.trim().toLowerCase();
        if (nomesExistentes.has(chave)) {
          ignorados++;
          continue;
        }
        nomesExistentes.add(chave);
        const preco = numeroDigitado(l.preco);
        if (!(preco > 0)) {
          falhas++;
          continue;
        }
        const erro = await onAdicionar({
          nome: l.nome.trim(),
          categoria: l.categoria.trim() || categorias[0] || "Sem categoria",
          preco,
          descricao: l.descricao,
          imagemArquivo: null,
          tamanhos: [],
          avisarClientes: false,
        });
        if (erro) falhas++;
        else ok++;
      }
      mostrarToast(`${ok} produto(s) importado(s)${ignorados ? `, ${ignorados} ignorado(s) (nome repetido)` : ""}${falhas ? `, ${falhas} falharam` : ""}.`, falhas ? "erro" : undefined);
    } finally {
      setImportandoCsv(false);
    }
  }

  // Importação de fotos em lote (item "Fotos dos produtos" do relatório BigDim->TeiFood,
  // 29/12/2026): casa cada arquivo com um produto pelo nome (sem extensão, acento ou caixa) em vez
  // de subir foto um a um. Produto sem foto correspondente, ou nome repetido entre produtos, fica
  // fora e aparece no relatório pra o lojista completar à mão.
  async function importarFotos(arquivos: File[]) {
    if (!onImportarFotos || arquivos.length === 0) return;
    setImportandoFotos(true);
    try {
      const resultado = await onImportarFotos(arquivos);
      setRelatorioFotos(resultado);
    } finally {
      setImportandoFotos(false);
    }
  }

  // Rascunho do cadastro (item 9 do relatório de limitações da migração BigDim->TeiFood,
  // 29/12/2026): se a aba fechar/travar no meio do preenchimento de um produto grande, reabrir
  // "Cadastrar produto" recupera o que já tinha sido digitado. Fica só no aparelho (localStorage),
  // nunca no banco; a foto escolhida não sobrevive (não dá pra guardar um File ali).
  const chaveRascunhoNovo = `trailler:rascunho-produto:${lojaSlug}`;
  useEffect(() => {
    if (!modalAberto) return;
    const t = setTimeout(() => {
      try {
        localStorage.setItem(chaveRascunhoNovo, JSON.stringify({ nome, categoria, preco, descricao, temTamanhos, tamanhos, grupos: novosGrupos }));
      } catch {
        /* localStorage indisponível (modo privado etc.): só não salva o rascunho */
      }
    }, 500);
    return () => clearTimeout(t);
  }, [modalAberto, chaveRascunhoNovo, nome, categoria, preco, descricao, temTamanhos, tamanhos, novosGrupos]);

  const abrirCadastro = () => {
    setAvisarClientes(false);
    setAbaNovo("basico");
    try {
      const bruto = localStorage.getItem(chaveRascunhoNovo);
      const r = bruto ? (JSON.parse(bruto) as { nome?: string; categoria?: string; preco?: string; descricao?: string; temTamanhos?: boolean; tamanhos?: TamanhoRascunho[]; grupos?: GrupoRascunho[] }) : null;
      if (r?.nome?.trim() && !nome.trim()) {
        setNome(r.nome);
        setCategoria(r.categoria ?? categorias[0]);
        setPreco(r.preco ?? "");
        setDescricao(r.descricao ?? "");
        setTemTamanhos(!!r.temTamanhos);
        if (r.tamanhos?.length) setTamanhos(r.tamanhos);
        if (r.grupos?.length) setNovosGrupos(r.grupos);
        mostrarToast("Recuperamos um rascunho que não tinha sido salvo.");
      }
    } catch {
      /* rascunho corrompido ou localStorage indisponível: ignora e abre em branco */
    }
    setModalAberto(true);
  };
  const alternarCategoria = (c: string) =>
    setRecolhidas((atual) => {
      const n = new Set(atual);
      if (n.has(c)) n.delete(c);
      else n.add(c);
      return n;
    });
  const faltamNoIfood = ifood ? produtos.filter((p) => p.ativo !== false && !p.rascunho && !ifood.vinculados.includes(p.id)).length : 0;
  const contagemCategorias = new Map<string, number>();
  for (const p of produtos) {
    const c = p.categoria?.trim() || "Sem categoria";
    contagemCategorias.set(c, (contagemCategorias.get(c) ?? 0) + 1);
  }
  const atual = editando ? (produtos.find((p) => p.id === editando.id) ?? editando) : null;
  // pra "copiar grupo de outro produto": só quem já tem complemento cadastrado, nunca o próprio produto em edição.
  const produtosComComplementos = useMemo(
    () => produtos.filter((p) => p.id !== editando?.id && (p.grupos?.length ?? 0) > 0).map((p) => ({ id: p.id, nome: p.nome, grupos: paraRascunho(p.grupos ?? []) })),
    [produtos, editando?.id],
  );
  const usaFicha = !!editando && !!insumos?.produtos.some((p) => p.id === editando.id && p.modo === "ficha");

  const temStatus = visiveis.some(
    (p) => p.rascunho || faltaIngrediente.has(p.id) || emPromocao(p) || ifood?.vinculados.includes(p.id) || (estoque?.disponivel && estoquePorId.get(p.id)?.ativo),
  );
  const colunas = temStatus ? COLUNAS : COLUNAS_SEM_STATUS;

  function linha(p: Produto, indice: number, total: number, categoria: string) {
    const e = estoque?.disponivel ? estoquePorId.get(p.id) : undefined;
    const pausado = !p.disponivel_hoje && !p.rascunho;
    const Principal = onEditar ? "button" : "div";
    const semIngrediente = faltaIngrediente.has(p.id) && !p.rascunho;
    return (
      <li key={p.id} className={cn("relative rounded-mv border border-admin-border bg-admin-card px-3 py-2 lg:rounded-none lg:border-0 lg:border-t lg:py-2.5", colunas)}>
        <Principal
          {...(onEditar ? { type: "button" as const, onClick: () => iniciarEdicao(p) } : {})}
          className={cn("flex min-h-14 w-full min-w-0 items-center gap-3 rounded-lg pr-11 text-left max-lg:mb-1 max-lg:border-b max-lg:border-admin-border max-lg:pb-2 lg:pr-0", onEditar && "hover:bg-admin-muted/60")}
        >
          <span className={cn("size-13 flex-none overflow-hidden rounded-lg bg-admin-muted", pausado && "grayscale")}>
            {p.imagem_url && (
              // eslint-disable-next-line @next/next/no-img-element -- lista admin, sem necessidade dos recursos do next/image
              <img src={p.imagem_url} alt="" className="h-full w-full object-cover" />
            )}
            {!p.imagem_url && (
              <span className="grid h-full w-full place-items-center text-admin-muted-foreground" title="Sem foto">
                <Camera className="size-5" aria-hidden />
                <span className="sr-only">Sem foto</span>
              </span>
            )}
          </span>
          <span className="min-w-0 flex-1">
            <span className="line-clamp-2 break-words font-bold text-admin-foreground">{p.nome}</span>
            {(p.grupos?.length ?? 0) > 0 && (
              <span className="block text-xs text-admin-muted-foreground">
                {p.grupos!.length} grupo{p.grupos!.length === 1 ? "" : "s"} de complementos
              </span>
            )}
          </span>
        </Principal>
        <div className={CELULA}>
          <Rotulo>Preço</Rotulo>
          <span className="block text-right text-sm font-bold tabular-nums text-admin-foreground lg:text-left">
            {p.tamanhos.length > 0
              ? p.tamanhos.map((t) => (
                  <span key={t.id} className="block whitespace-nowrap">{t.nome} {formatMoney(precoBase(t))}</span>
                ))
              : formatMoney(precoBase(p))}
          </span>
        </div>
        <div className={cn(CELULA, "max-lg:has-[>div:empty]:hidden", !temStatus && "hidden lg:hidden")}>
          <span className="lg:hidden"><Rotulo>Status</Rotulo></span>
          <div className="flex min-w-0 flex-wrap items-center justify-end gap-1 lg:justify-start">
            {p.rascunho ? <Selo cor={FUNDO_SITUACAO.pendente}><ChannelLogo origem="ifood" altura={14} />Rascunho do iFood</Selo> : semIngrediente ? <Selo cor={FUNDO_SITUACAO.erro}>Sem ingrediente</Selo> : null}
            {emPromocao(p) && <Selo cor="bg-destaque-suave text-navy">Em promoção</Selo>}
            {ifood?.vinculados.includes(p.id) && <Selo cor="bg-admin-muted text-admin-muted-foreground"><ChannelLogo origem="ifood" altura={14} />No iFood</Selo>}
            {e?.ativo && (
              <button type="button" onClick={() => iniciarEdicao(p, "estoque")} aria-label={`Abrir estoque de ${p.nome}`} className="flex min-h-9 flex-wrap items-center justify-end gap-1 rounded-lg text-left hover:bg-admin-muted lg:justify-start">
                <span className="text-xs font-bold tabular-nums text-admin-foreground">{e.previsao.disponivel} un.</span>
                <SeloSituacao situacao={e.previsao.situacao} className="rounded-[5px] px-2 text-xs font-bold" />
              </button>
            )}
            {p.rascunho && onPublicar && (
              <Button size="sm" variant="outline" onClick={() => onPublicar(p.id)}>
                Publicar
              </Button>
            )}
          </div>
        </div>
        <div className={CELULA}>
          <Rotulo>Disponível</Rotulo>
          <label className="flex min-h-11 cursor-pointer items-center gap-2 lg:flex-col lg:items-start lg:justify-center lg:gap-1">
            <Switch aria-label={`${p.nome}: disponível hoje`} checked={p.disponivel_hoje} onCheckedChange={() => onToggleDisponivel(p.id)} />
            <span className={cn("text-xs font-bold", p.disponivel_hoje ? "text-sit-pronto" : "text-sit-erro")}>{p.disponivel_hoje ? "Disponível" : "Pausado"}</span>
          </label>
        </div>
        <div className="max-lg:absolute max-lg:right-1.5 max-lg:top-3">
          <DropdownMenu modal={false}>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon" className="size-11 flex-none" aria-label={`Mais ações de ${p.nome}`}>
                <MoreHorizontal className="size-5" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {onEditar && (
                <DropdownMenuItem onSelect={() => iniciarEdicao(p)}>
                  <Pencil /> Editar
                </DropdownMenuItem>
              )}
              {onEditar && estoque?.disponivel && (
                <DropdownMenuItem onSelect={() => iniciarEdicao(p, "estoque")}>
                  <Boxes /> {e?.ativo ? "Estoque" : "Controlar estoque"}
                </DropdownMenuItem>
              )}
              {ifood && !p.rascunho && (
                <DropdownMenuItem onSelect={() => setIfoodEnviar(p)}>
                  <ChannelLogo origem="ifood" altura={16} /> {ifood.vinculados.includes(p.id) ? "Atualizar no iFood" : "Enviar ao iFood"}
                </DropdownMenuItem>
              )}
              {onDuplicar && (
                <DropdownMenuItem onSelect={() => onDuplicar(p.id)}>
                  <Copy /> Duplicar
                </DropdownMenuItem>
              )}
              {podeReordenar && onMoverProduto && (
                <>
                  <DropdownMenuItem disabled={indice === 0} onSelect={() => moverProdutoNaCategoria(categoria, indice, "cima")}>
                    <ArrowUp /> Mover pra cima
                  </DropdownMenuItem>
                  <DropdownMenuItem disabled={indice === total - 1} onSelect={() => moverProdutoNaCategoria(categoria, indice, "baixo")}>
                    <ArrowDown /> Mover pra baixo
                  </DropdownMenuItem>
                </>
              )}
              <DropdownMenuSeparator />
              <DropdownMenuItem className="text-admin-destructive" onSelect={() => setRemovendo(p)}>
                <Trash2 /> Remover
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </li>
    );
  }

  return (
    <AppShell lojaSlug={lojaSlug} nomeLoja={nomeLoja}>
      <div className="space-y-4">
        <PageHeader
          title="Cardápio"
         
          action={
            <div className="flex flex-wrap gap-2">
              {ifood && (
                <DropdownMenu modal={false}>
                  <DropdownMenuTrigger asChild>
                    <Button variant="outline" className="h-11">
                      <ChannelLogo origem="ifood" altura={16} /> iFood <ChevronDown />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem onSelect={() => setIfoodVer(true)}>
                      <Eye /> Ver no iFood
                    </DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => setIfoodLote(true)}>
                      <Layers /> Atualizar em lote
                    </DropdownMenuItem>
                    {faltamNoIfood > 0 && (
                      <DropdownMenuItem onSelect={() => setIfoodTodos(true)}>
                        <Send /> Enviar todos ao iFood ({faltamNoIfood})
                      </DropdownMenuItem>
                    )}
                  </DropdownMenuContent>
                </DropdownMenu>
              )}
              <Button variant="outline" className="h-11" disabled={importandoCsv} onClick={() => inputCsvProdutosRef.current?.click()}>
                <Upload /> {importandoCsv ? "Importando..." : "Importar CSV"}
              </Button>
              <input
                ref={inputCsvProdutosRef}
                type="file"
                accept=".csv,text/csv"
                className="hidden"
                onChange={(e) => {
                  const arquivo = e.target.files?.[0];
                  e.target.value = "";
                  if (arquivo) void importarCsv(arquivo);
                }}
              />
              {onImportarFotos && (
                <>
                  <Button variant="outline" className="h-11" disabled={importandoFotos} onClick={() => inputFotosLoteRef.current?.click()}>
                    <Camera /> {importandoFotos ? "Importando..." : "Importar fotos"}
                  </Button>
                  <input
                    ref={inputFotosLoteRef}
                    type="file"
                    accept="image/*"
                    multiple
                    className="hidden"
                    onChange={(e) => {
                      const arquivos = [...(e.target.files ?? [])];
                      e.target.value = "";
                      if (arquivos.length) void importarFotos(arquivos);
                    }}
                  />
                </>
              )}
              {!souAtendente && (
                <Button variant="aceitar" className="h-11 rounded-full px-5" onClick={abrirCadastro}>
                  <Plus /> Cadastrar produto
                </Button>
              )}
            </div>
          }
        />

        {relatorioFotos && (
          <Panel className="space-y-3 p-4">
            <div className="flex items-start justify-between gap-3">
              <p className="text-sm font-semibold">
                {relatorioFotos.casados.length} foto(s) importada(s)
                {relatorioFotos.naoCasados.length ? ` · ${relatorioFotos.naoCasados.length} sem produto correspondente` : ""}
              </p>
              <Button variant="outline" size="sm" onClick={() => setRelatorioFotos(null)}>
                Fechar
              </Button>
            </div>
            {relatorioFotos.naoCasados.length > 0 && (
              <div className="text-sm text-admin-muted-foreground">
                <p className="font-medium text-admin-foreground">Não casaram (nome do arquivo precisa ser igual ao do produto):</p>
                <ul className="mt-1 list-inside list-disc">
                  {relatorioFotos.naoCasados.map((a, i) => (
                    <li key={i} className="truncate">
                      {a}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </Panel>
        )}

        {onPublicar && contagemSituacao.rascunhos > 0 && (
          <p className={cn("rounded-lg px-4 py-2.5 text-sm font-semibold", FUNDO_SITUACAO.pendente)}>
            <span className="mr-2 inline-block align-[-3px]"><ChannelLogo origem="ifood" altura={16} /></span>
            {contagemSituacao.rascunhos} {contagemSituacao.rascunhos === 1 ? "produto importado do iFood aguarda publicação: os clientes ainda não veem." : "produtos importados do iFood aguardam publicação: os clientes ainda não veem."}{" "}
            <button type="button" className="min-h-9 font-extrabold underline" onClick={() => { setFiltroCategoria("Todas"); setSituacao("rascunhos"); }}>
              Ver rascunhos
            </button>
          </p>
        )}

        {contagemSituacao.semfoto > 0 && situacao !== "semfoto" && (
          <p className="flex flex-wrap items-center gap-x-2 rounded-lg border border-admin-border bg-admin-card px-4 py-1.5 text-sm font-semibold">
            <Camera className="size-4 shrink-0 text-navy" aria-hidden />
            {contagemSituacao.semfoto === 1 ? "1 produto está sem foto no cardápio." : `${contagemSituacao.semfoto} produtos estão sem foto no cardápio.`}
            <button type="button" className="min-h-9 font-extrabold underline" onClick={() => { setFiltroCategoria("Todas"); setSituacao("semfoto"); }}>
              Ver quais
            </button>
          </p>
        )}

        {produtos.length === 0 ? (
          <Panel>
            <EmptyState illustration="menu" title="Monte seu primeiro cardápio" description='Use "Cadastrar produto" pra adicionar o primeiro.' action={souAtendente ? undefined : <Button variant="outline" className="h-11" onClick={abrirCadastro}><Plus /> Cadastrar produto</Button>} />
          </Panel>
        ) : (
          <>
            <div className="flex flex-col gap-2.5">
              <SearchBox placeholder="Buscar produto" value={busca} onChange={setBusca} className="sm:max-w-[560px]" />
              <Chips
                rotulo="Filtrar o cardápio"
                valor={situacao !== "todos" ? `s:${situacao}` : `c:${filtroCategoria}`}
                onChange={(v) => {
                  const resto = v.slice(2);
                  setFiltroCategoria(v.startsWith("c:") ? resto : "Todas");
                  setSituacao(v.startsWith("s:") ? (resto as FiltroSituacao) : "todos");
                }}
                itens={[
                  { valor: "c:Todas", rotulo: "Todos" },
                  ...[...todasCategorias.filter((c) => contagemCategorias.has(c) || c === filtroCategoria), ...(contagemCategorias.has("Sem categoria") ? ["Sem categoria"] : [])].map((c) => ({ valor: `c:${c}`, rotulo: c })),
                  ...(
                    [
                      { valor: "pausados", rotulo: "Pausados" },
                      { valor: "estoque", rotulo: "Repor" },
                      { valor: "rascunhos", rotulo: "Rascunhos" },
                      { valor: "semfoto", rotulo: "Sem foto" },
                    ] as { valor: FiltroSituacao; rotulo: string }[]
                  )
                    .filter((i) => i.valor === situacao || contagemSituacao[i.valor] > 0)
                    .map((i) => ({ valor: `s:${i.valor}`, rotulo: i.rotulo, contador: contagemSituacao[i.valor] })),
                ]}
              />
            </div>

            <Panel className="max-lg:border-0 max-lg:bg-transparent max-lg:shadow-none lg:p-4">
              <h2 className="mb-3 text-lg font-extrabold text-admin-foreground max-lg:px-0.5">Produtos</h2>
              {visiveis.length === 0 ? (
                <EmptyState illustration="menu" title="Nada encontrado" />
              ) : (
                <>
                  <div aria-hidden className={cn("hidden rounded-t-lg bg-admin-muted py-3 text-xs font-bold uppercase tracking-wide text-admin-muted-foreground", colunas)}>
                    <span>Produto</span>
                    <span>Preço</span>
                    {temStatus && <span>Status</span>}
                    <span>Disponível</span>
                  </div>
                  {porCategoria.map(([nomeCategoria, lista], indiceCategoria) => {
                    const fechada = recolhidas.has(nomeCategoria);
                    return (
                      <section key={nomeCategoria} className="max-lg:mb-3 lg:border-t lg:border-admin-border">
                        <h3 className="flex min-h-11 items-center gap-1 max-lg:px-0.5 lg:px-4">
                          <button type="button" aria-expanded={!fechada} onClick={() => alternarCategoria(nomeCategoria)} className="flex min-h-11 min-w-0 flex-1 items-center gap-2 text-left hover:bg-admin-muted/60">
                            <ChevronDown className={cn("size-4 flex-none transition-transform motion-reduce:transition-none", fechada && "-rotate-90")} />
                            <span className="min-w-0 flex-1 truncate text-sm font-extrabold text-admin-foreground">{nomeCategoria}</span>
                            <span className="text-xs font-bold text-admin-muted-foreground">
                              {lista.filter((x) => x.disponivel_hoje).length}/{lista.length} disponíveis
                            </span>
                          </button>
                          {podeReordenar && onMoverCategoria && (
                            <>
                              <Button variant="ghost" size="icon" className="size-9 flex-none" disabled={indiceCategoria === 0} onClick={() => moverCategoria(indiceCategoria, "cima")} aria-label={`Mover categoria ${nomeCategoria} pra cima`}>
                                <ArrowUp className="size-4" />
                              </Button>
                              <Button variant="ghost" size="icon" className="size-9 flex-none" disabled={indiceCategoria === porCategoria.length - 1} onClick={() => moverCategoria(indiceCategoria, "baixo")} aria-label={`Mover categoria ${nomeCategoria} pra baixo`}>
                                <ArrowDown className="size-4" />
                              </Button>
                            </>
                          )}
                        </h3>
                        {!fechada && (
                          <ul className="max-lg:space-y-2">
                            {lista.map((p, i) => linha(p, i, lista.length, nomeCategoria))}
                          </ul>
                        )}
                      </section>
                    );
                  })}
                </>
              )}
            </Panel>

          </>
        )}
      </div>

      {ifood && (
        <>
          <DialogoEnviarIfood key={ifoodEnviar?.id ?? "vazio"} lojaId={ifood.lojaId} produto={ifoodEnviar} jaNoIfood={!!ifoodEnviar && ifood.vinculados.includes(ifoodEnviar.id)} aberto={!!ifoodEnviar} onFechar={() => setIfoodEnviar(null)} onFeito={ifood.aoConcluir} />
          <DialogoLoteIfood lojaId={ifood.lojaId} produtos={produtos.filter((p) => ifood.vinculados.includes(p.id))} aberto={ifoodLote} onFechar={() => setIfoodLote(false)} />
          <DialogoEnviarTodos lojaId={ifood.lojaId} produtos={produtos.filter((p) => p.ativo !== false && !p.rascunho && !ifood.vinculados.includes(p.id))} aberto={ifoodTodos} onFechar={() => setIfoodTodos(false)} aoVincular={ifood.aoVincular} />
          <DialogoCardapioIfood lojaId={ifood.lojaId} aberto={ifoodVer} onFechar={() => setIfoodVer(false)} />
        </>
      )}

      <Dialog open={modalAberto} onOpenChange={setModalAberto}>
        <DialogContent className={PAINEL}>
          <DialogHeader className="px-4 pt-4 text-left sm:px-6">
            <DialogTitle>Cadastrar produto</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
            <div className="px-4 pt-2 sm:px-6 [&>[role=tablist]]:overflow-y-hidden [&>[role=tablist]]:[scrollbar-width:none]">
              <Abas itens={[{ valor: "basico", rotulo: "Básico" }, { valor: "preco", rotulo: "Preço e opções" }]} valor={abaNovo} onChange={(v) => setAbaNovo(v as "basico" | "preco")} />
            </div>
            <div className={CORPO}>
              <div className={cn("space-y-3", abaNovo !== "basico" && "hidden")}>
                {temAssistente && (
                  <div className="flex items-start gap-2.5 rounded-xl border border-admin-border bg-admin-muted/60 p-3 text-sm">
                    <Sparkles className="mt-0.5 size-4 shrink-0 text-admin-primary" />
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold">Tem uma foto do prato? Eu preencho nome, categoria e descrição pra você.</p>
                      <button
                        type="button"
                        disabled={analisandoFoto}
                        onClick={() => inputFotoIaRef.current?.click()}
                        className="mt-2 flex h-9 items-center gap-2 rounded-full bg-mostarda px-4 font-(family-name:--font-marca) text-sm font-semibold text-navy disabled:opacity-60"
                      >
                        {analisandoFoto ? "Olhando a foto…" : "Usar foto do prato"}
                      </button>
                      <input
                        ref={inputFotoIaRef}
                        type="file"
                        accept="image/*"
                        capture="environment"
                        className="hidden"
                        onChange={(e) => {
                          const arquivo = e.target.files?.[0];
                          e.target.value = "";
                          if (arquivo) void analisarFotoProduto(arquivo);
                        }}
                      />
                    </div>
                  </div>
                )}
                <CamposBasicos
                  foto={preview}
                  onFoto={(f) => {
                    setImagemArquivo(f);
                    if (f) setImagemUrl("");
                  }}
                  urlFoto={imagemUrl}
                  onUrlFoto={(v) => {
                    setImagemUrl(v);
                    if (v.trim()) setImagemArquivo(null);
                  }}
                  nome={nome}
                  onNome={setNome}
                  categoria={categoria}
                  onCategoria={setCategoria}
                  categoriasSugeridas={todasCategorias}
                  descricao={descricao}
                  onDescricao={setDescricao}
                  inputRef={inputArquivoRef}
                />
              </div>
              <div className={cn("space-y-4", abaNovo !== "preco" && "hidden")}>
                {!temTamanhos && (
                  <div>
                    <label htmlFor="preco" className={rotuloCampo}>Preço (R$)</label>
                    <Input id="preco" type="text" inputMode="decimal" value={preco} onChange={(e) => setPreco(e.target.value)} placeholder="24,90" />
                  </div>
                )}
                <label className="flex min-h-11 cursor-pointer items-center justify-between gap-3 rounded-lg bg-admin-muted px-3 py-2.5">
                  <span>
                    <span className="block text-sm font-semibold text-admin-foreground">Tem tamanhos diferentes?</span>
                  </span>
                  <Switch aria-label="Produto com tamanhos" checked={temTamanhos} onCheckedChange={() => setTemTamanhos((v) => !v)} />
                </label>
                {temTamanhos && (
                  <div className="space-y-2">
                    {tamanhos.map((t, i) => (
                      <LinhaTamanho key={i} nome={t.nome} preco={t.preco} onNome={(v) => atualizarTamanho(i, "nome", v)} onPreco={(v) => atualizarTamanho(i, "preco", v)} onRemover={() => removerLinhaTamanho(i)} />
                    ))}
                    <Button type="button" variant="outline" className="h-11" onClick={() => setTamanhos((atual) => [...atual, { nome: "", preco: "" }])}>
                      <Plus /> Adicionar tamanho
                    </Button>
                  </div>
                )}
                {comComplementos && (
                  <div className="space-y-2 border-t border-admin-border pt-4">
                    <ComplementosEditor
                      grupos={novosGrupos}
                      onChange={(g) => {
                        setNovosGrupos(g);
                        setErroNovosComplementos(null);
                      }}
                      outrosProdutos={produtosComComplementos}
                    />
                    <Erro>{erroNovosComplementos}</Erro>
                  </div>
                )}
                <label className="flex min-h-11 cursor-pointer items-center justify-between gap-3 rounded-lg bg-admin-muted px-3 py-2.5">
                  <span className="text-sm font-semibold text-admin-foreground">Avisar os clientes por notificação</span>
                  <Switch aria-label="Avisar os clientes por notificação" checked={avisarClientes} onCheckedChange={setAvisarClientes} />
                </label>
                <p className="text-xs text-admin-muted-foreground">Quer controlar as unidades? Depois de cadastrar, abra o produto em Estoque.</p>
              </div>
            </div>
            <div className={RODAPE}>
              <div className="mr-auto min-w-0">
                <Erro>{erroCadastro}</Erro>
              </div>
              <Button type="button" variant="outline" className="h-11" onClick={() => setModalAberto(false)}>
                Cancelar
              </Button>
              <Button type="submit" disabled={enviando} className="h-11">
                <Plus /> {enviando ? "Cadastrando..." : "Cadastrar produto"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={!!editando} onOpenChange={(v) => !v && fecharEdicao()}>
        {editando && atual && (
          <DialogContent className={PAINEL}>
            <DialogHeader className="px-4 pt-4 text-left sm:px-6">
              <DialogTitle className="line-clamp-2 break-words">{atual.nome}</DialogTitle>
              <DialogDescription>
                {emPromocao(editando) ? "Em promoção: aqui você altera o preço normal, e o desconto continua sendo aplicado." : "Editar produto"}
              </DialogDescription>
            </DialogHeader>
            {atual.rascunho && onPublicar && (
              <div className={cn("mx-4 mt-2 flex flex-wrap items-center justify-between gap-2 rounded-lg px-3 py-2 text-sm font-semibold sm:mx-6", FUNDO_SITUACAO.pendente)}>
                <span className="inline-flex items-center gap-2"><ChannelLogo origem="ifood" altura={16} />Rascunho do iFood: os clientes ainda não veem.</span>
                <Button size="sm" variant="outline" onClick={() => onPublicar(atual.id)}>Publicar</Button>
              </div>
            )}
            <div className="px-4 pt-2 sm:px-6 [&>[role=tablist]]:overflow-y-hidden [&>[role=tablist]]:[scrollbar-width:none] max-sm:[&_[role=tab]]:px-1.5 max-sm:[&_[role=tab]]:text-[13px]">
              <Abas
                itens={[
                  { valor: "basico", rotulo: "Básico" },
                  { valor: "preco", rotulo: "Tamanhos e opções" },
                  ...(estoque ? [{ valor: "estoque", rotulo: insumos ? "Estoque e ficha" : "Estoque" }] : []),
                  ...(ifood && !atual.rascunho ? [{ valor: "canais", rotulo: "Canais" }] : []),
                ]}
                valor={aba}
                onChange={(v) => setAba(v as AbaEditor)}
              />
            </div>
            <div className={CORPO}>
              {aba === "basico" && (
                <div className="space-y-6">
                  <CamposBasicos
                    foto={editImagemUrl ?? (editImagemUrlLink.trim() || editando.imagem_url) ?? null}
                    onFoto={(f) => {
                      setEditImagem(f);
                      if (f) setEditImagemUrlLink("");
                    }}
                    urlFoto={editImagemUrlLink}
                    onUrlFoto={(v) => {
                      setEditImagemUrlLink(v);
                      if (v.trim()) setEditImagem(null);
                    }}
                    nome={editNome} onNome={setEditNome} categoria={editCategoria} onCategoria={setEditCategoria} categoriasSugeridas={todasCategorias} descricao={editDescricao} onDescricao={setEditDescricao}
                    preco={editando.tamanhos.length === 0 ? (
                      <div>
                        <label htmlFor="edit-preco" className={rotuloCampo}>Preço (R$)</label>
                        <Input id="edit-preco" type="text" inputMode="decimal" value={editPreco} onChange={(e) => setEditPreco(e.target.value)} disabled={souAtendente} />
                        {souAtendente && <p className="mt-1 text-xs text-admin-muted-foreground">Atendente não muda preço.</p>}
                      </div>
                    ) : undefined}
                  />
                  <OndeVende cardapio={atual.disponivel_hoje && !atual.rascunho} ifood={ifood && !atual.rascunho ? ifood.vinculados.includes(atual.id) : null} />
                  {insumos && (
                    <CustoMargem
                      dados={insumos}
                      produtoId={atual.id}
                      preco={editando.tamanhos.length === 0 ? numeroDigitado(editPreco) : null}
                      emOferta={emPromocao(editando)}
                      onVerFicha={() => {
                        setAba("estoque");
                        setSubEstoque("Ficha técnica");
                      }}
                    />
                  )}
                  <div className="flex flex-wrap items-center gap-2 border-t border-admin-border pt-4">
                    {onDuplicar && (
                      <Button
                        type="button"
                        variant="ghost"
                        className="h-11"
                        onClick={() => {
                          setEditando(null);
                          onDuplicar(atual.id);
                        }}
                      >
                        <Copy /> Duplicar produto
                      </Button>
                    )}
                    <Button
                      type="button"
                      variant="ghost"
                      className="h-11 text-admin-destructive"
                      onClick={() => {
                        setEditando(null);
                        setRemovendo(atual);
                      }}
                    >
                      <Trash2 /> Remover produto
                    </Button>
                  </div>
                </div>
              )}
              {aba === "preco" && (
                <div className="space-y-4">
                  {editando.tamanhos.length > 0 && (
                    <div className="space-y-2">
                      <span className={rotuloCampo}>Tamanhos e preços</span>
                      {editTamanhos.map((t, i) => (
                        <LinhaTamanho
                          key={t.id ?? `novo-${i}`}
                          nome={t.nome}
                          preco={t.preco}
                          onNome={(v) => setEditTamanhos((a) => a.map((x, j) => (j === i ? { ...x, nome: v } : x)))}
                          onPreco={(v) => setEditTamanhos((a) => a.map((x, j) => (j === i ? { ...x, preco: v } : x)))}
                          precoDesabilitado={souAtendente}
                          // tamanho já salvo não se apaga (pedidos antigos dependem dele); só o que acabou de ser adicionado
                          onRemover={souAtendente || t.id ? undefined : () => setEditTamanhos((a) => a.filter((_, j) => j !== i))}
                        />
                      ))}
                      {!souAtendente && (
                        <Button type="button" variant="outline" className="h-11" onClick={() => setEditTamanhos((a) => [...a, { nome: "", preco: "" }])}>
                          <Plus /> Adicionar tamanho
                        </Button>
                      )}
                      <Erro>{erroTamanhos}</Erro>
                    </div>
                  )}
                  {!comComplementos && editando.tamanhos.length === 0 && <p className="text-sm text-admin-muted-foreground">Sem tamanhos nem adicionais.</p>}
                  {comComplementos && (
                    <div className="space-y-2 border-t border-admin-border pt-4">
                      <ComplementosEditor
                        grupos={editGrupos}
                        onChange={(g) => {
                          setEditGrupos(g);
                          setErroComplementos(null);
                        }}
                        outrosProdutos={produtosComComplementos}
                      />
                      <Erro>{erroComplementos}</Erro>
                    </div>
                  )}
                </div>
              )}
              {aba === "estoque" && estoque && (
                <div className="space-y-4">
                  {insumos && <Segmented items={["Unidades prontas", "Ficha técnica"]} value={subEstoque} onChange={(v) => setSubEstoque(v as typeof subEstoque)} />}
                  {insumos && subEstoque === "Ficha técnica" ? (
                    <FichaTecnica key={editando.id} produtoId={editando.id} dados={insumos} />
                  ) : usaFicha ? (
                    <p className="text-sm text-admin-muted-foreground">Este produto consome os ingredientes pela ficha técnica. Para voltar a contar unidades, troque o controle em Ficha técnica.</p>
                  ) : estoquePorId.has(editando.id) ? (
                    <EstoqueProduto produto={estoquePorId.get(editando.id)!} />
                  ) : (
                    <p className="text-sm text-admin-muted-foreground">
                      {estoque.disponivel ? "Recarregue a página para controlar o estoque deste produto." : "O controle de estoque não está disponível no momento."}
                    </p>
                  )}
                </div>
              )}
              {aba === "canais" && ifood && (
                <div className="space-y-3 rounded-lg border border-admin-border p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-2 text-base font-extrabold"><ChannelLogo origem="ifood" />iFood</span>
                    <Selo cor={ifood.vinculados.includes(atual.id) ? FUNDO_SITUACAO.pronto : FUNDO_SITUACAO.concluido}>
                      {ifood.vinculados.includes(atual.id) ? "No iFood" : "Ainda não enviado"}
                    </Selo>
                  </div>
                  <p className="text-sm text-admin-muted-foreground">Envio do produto, preço e pausa por canal e horário de venda no iFood. Vale o que já está salvo aqui.</p>
                  <Button variant="outline" className="h-11" onClick={() => setIfoodEnviar(atual)}>
                    <UploadCloud /> {ifood.vinculados.includes(atual.id) ? "Atualizar no iFood" : "Enviar ao iFood"}
                  </Button>
                </div>
              )}
            </div>
            {(aba === "basico" || aba === "preco" || alterado) && (
              <div className={cn(RODAPE, alterado && "bg-destaque-suave")}>
                <div className="mr-auto min-w-0">
                  {erroEdicao ? <Erro>{erroEdicao}</Erro> : alterado && <p className="text-sm font-extrabold">Alterações não salvas</p>}
                </div>
                <Button variant="outline" className="h-11 rounded-full text-admin-foreground" onClick={fecharEdicao}>
                  {alterado ? "Descartar" : "Fechar"}
                </Button>
                <Button variant="aceitar" className="h-11 rounded-full" onClick={salvarEdicao}>
                  Salvar
                </Button>
              </div>
            )}
          </DialogContent>
        )}
      </Dialog>
      <ConfirmarExclusao
        aberto={!!removendo}
        titulo={`Remover "${removendo?.nome ?? ""}"?`}
        descricao="O produto some do cardápio dos clientes. Os pedidos antigos continuam no histórico."
        onCancelar={() => setRemovendo(null)}
        onConfirmar={() => {
          if (removendo) onRemover(removendo.id);
          setRemovendo(null);
        }}
      />
    </AppShell>
  );
}
