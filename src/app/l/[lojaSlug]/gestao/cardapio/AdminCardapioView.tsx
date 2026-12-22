"use client";

// Visual novo (portado do protótipo Lovable "MesaViva", ver CLAUDE.md).
// Props inalteradas em relação à versão antiga (PhoneShell): continua
// recebendo dado real via AdminCardapioSupabase, ou mock via
// AdminCardapioMock, sem precisar mexer nesses dois wrappers.
import { useEffect, useId, useMemo, useRef, useState, type FormEvent } from "react";
import { useParams } from "next/navigation";
import { Boxes, ChevronDown, Eye, Layers, MoreHorizontal, Pencil, Plus, Send, Trash2, UploadCloud } from "lucide-react";
import { EstoqueProduto } from "@/components/admin/estoque/EstoqueProduto";
import { SeloSituacao } from "@/components/admin/estoque/SeloSituacao";
import { FichaTecnica } from "@/components/admin/insumos/FichaTecnica";
import type { DadosInsumos } from "@/lib/insumos/tipos";
import { semIngredienteParaVender } from "@/lib/insumos/disponibilidade";
import type { DadosEstoque, ProdutoEstoque } from "@/lib/estoque/tipos";
import { AppShell } from "@/components/admin/mesaviva/app-shell";
import { ConfirmarExclusao } from "@/components/admin/mesaviva/confirmar-exclusao";
import { Abas, EmptyState, FUNDO_SITUACAO, PageHeader, Panel, SearchBox, Segmented } from "@/components/admin/mesaviva/shared";
import { Chips } from "@/components/admin/estoque/Chips";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/shadcn/dropdown-menu";
import { Textarea } from "@/components/ui/shadcn/textarea";
import { Button } from "@/components/ui/shadcn/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/shadcn/dialog";
import { Input } from "@/components/ui/shadcn/input";
import { Switch } from "@/components/ui/shadcn/switch";
import { formatMoney } from "@/lib/format";
import { cn } from "@/lib/cn";
import type { Produto } from "@/lib/types";
import { paraRascunho, validarGrupos, type GrupoRascunho } from "@/lib/complementos";
import { ComplementosEditor } from "./ComplementosEditor";
import { DialogoCardapioIfood, DialogoEnviarIfood, DialogoEnviarTodos, DialogoLoteIfood } from "./IfoodCardapio";

const categorias = ["Lanches", "Pratos", "Espetinhos", "Porções", "Bebidas", "Sobremesas", "Promoções"];

export interface NovoProdutoInput {
  nome: string;
  categoria: string;
  preco: number;
  descricao: string;
  imagemArquivo: File | null;
  tamanhos: { nome: string; preco: number }[];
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

type FiltroSituacao = "todos" | "disponiveis" | "pausados" | "estoque" | "rascunhos";

const campoSelect =
  "h-11 w-full rounded-md border border-admin-input bg-admin-card px-3 text-sm text-admin-foreground outline-none focus-visible:ring-2 focus-visible:ring-admin-ring";
const rotuloCampo = "mb-1.5 block text-xs font-bold text-admin-muted-foreground";
// editor de produto: painel lateral largo no computador, tela cheia no celular
const PAINEL =
  "left-auto right-0 top-0 flex h-dvh max-h-dvh w-full max-w-2xl translate-x-0 translate-y-0 flex-col gap-0 overflow-hidden rounded-none p-0 sm:rounded-l-2xl max-sm:top-0 max-sm:h-dvh max-sm:max-h-dvh max-sm:rounded-none max-sm:pb-0";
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

function Selo({ cor, children }: { cor: string; children: string }) {
  return <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-bold", cor)}>{children}</span>;
}

/** Aba "Básico": mesma no cadastro e na edição. */
function CamposBasicos({
  foto, onFoto, nome, onNome, categoria, onCategoria, categoriasSugeridas, descricao, onDescricao, inputRef,
}: {
  foto: string | null;
  onFoto: (f: File | null) => void;
  nome: string;
  onNome: (v: string) => void;
  categoria: string;
  onCategoria: (v: string) => void;
  categoriasSugeridas: string[];
  descricao: string;
  onDescricao: (v: string) => void;
  inputRef?: React.Ref<HTMLInputElement>;
}) {
  const id = useId();
  return (
    <div className="grid gap-4">
      <label className="flex cursor-pointer items-center gap-4 rounded-lg border border-dashed border-admin-border p-3 hover:bg-admin-muted focus-within:ring-2 focus-within:ring-admin-ring">
        <span className="grid size-20 flex-none place-items-center overflow-hidden rounded-lg bg-admin-muted text-admin-muted-foreground">
          {foto ? (
            // eslint-disable-next-line @next/next/no-img-element -- prévia local (blob:) ou lista admin
            <img src={foto} alt="Foto do produto" className="h-full w-full object-cover" />
          ) : (
            <UploadCloud className="size-6" />
          )}
        </span>
        <span className="min-w-0">
          <span className="block text-sm font-bold text-admin-foreground">{foto ? "Trocar foto" : "Escolher foto"}</span>
          <span className="block text-xs text-admin-muted-foreground">Foto do produto no cardápio</span>
        </span>
        <input ref={inputRef} type="file" accept="image/*" className="sr-only" onChange={(e) => onFoto(e.target.files?.[0] ?? null)} />
      </label>
      <div>
        <label htmlFor={`${id}-nome`} className={rotuloCampo}>Nome do produto</label>
        <Input id={`${id}-nome`} value={nome} onChange={(e) => onNome(e.target.value)} placeholder="Ex: Burger Vegano" />
      </div>
      <div>
        <label htmlFor={`${id}-categoria`} className={rotuloCampo}>Categoria</label>
        <Input id={`${id}-categoria`} list={`${id}-lista`} value={categoria} onChange={(e) => onCategoria(e.target.value)} placeholder="Escolha ou digite uma nova" />
        <datalist id={`${id}-lista`}>
          {categoriasSugeridas.map((c) => (
            <option key={c} value={c} />
          ))}
        </datalist>
      </div>
      <div>
        <label htmlFor={`${id}-descricao`} className={rotuloCampo}>Descrição (opcional)</label>
        <Textarea id={`${id}-descricao`} value={descricao} onChange={(e) => onDescricao(e.target.value)} rows={3} placeholder="Ex: Pão brioche, queijo cheddar e molho da casa" className="resize-none" />
      </div>
    </div>
  );
}

/** Nome e preço de cada tamanho, lado a lado. */
function LinhaTamanho({ nome, preco, onNome, onPreco, onRemover }: { nome: string; preco: string; onNome: (v: string) => void; onPreco: (v: string) => void; onRemover?: () => void }) {
  return (
    <div className="flex items-center gap-2">
      <Input aria-label="Nome do tamanho" value={nome} onChange={(e) => onNome(e.target.value)} placeholder="Nome (P, M, G...)" className="w-28 flex-none" />
      <Input aria-label="Preço do tamanho" type="number" step="0.01" value={preco} onChange={(e) => onPreco(e.target.value)} placeholder="Preço (R$)" className="min-w-0 flex-1" />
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
  onRemover,
  onEditar,
  onPublicar,
  comComplementos = false,
  enviando = false,
  estoque,
  insumos,
  ifood,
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
  onRemover: (id: string) => void;
  // opcional: sem ele (modo mock) o lápis de edição não aparece
  onEditar?: (id: string, input: EdicaoProdutoInput) => void;
  // publica um rascunho importado do iFood (sem ele o botão não aparece)
  onPublicar?: (id: string) => void;
  // liga o editor de complementos no diálogo de edição
  comComplementos?: boolean;
  enviando?: boolean;
}) {
  const { lojaSlug } = useParams<{ lojaSlug: string }>();
  const [modalAberto, setModalAberto] = useState(false);
  const [ifoodEnviar, setIfoodEnviar] = useState<Produto | null>(null);
  const [ifoodLote, setIfoodLote] = useState(false);
  const [ifoodVer, setIfoodVer] = useState(false);
  const [ifoodTodos, setIfoodTodos] = useState(false);
  const [nome, setNome] = useState("");
  const [categoria, setCategoria] = useState(categorias[0]);
  const [preco, setPreco] = useState("");
  const [descricao, setDescricao] = useState("");
  const [imagemArquivo, setImagemArquivo] = useState<File | null>(null);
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
  const [busca, setBusca] = useState("");
  const [filtroCategoria, setFiltroCategoria] = useState("Todas");
  const [situacao, setSituacao] = useState<FiltroSituacao>("todos");
  const inputArquivoRef = useRef<HTMLInputElement>(null);

  const preview = useMemo(() => (imagemArquivo ? URL.createObjectURL(imagemArquivo) : null), [imagemArquivo]);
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
    .map((t) => ({ nome: t.nome.trim(), preco: Number(t.preco) }))
    .filter((t) => t.nome && t.preco > 0);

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
    setEditGrupos(paraRascunho(p.grupos ?? []));
    setErroComplementos(null);
    setErroTamanhos(null);
    setErroEdicao(null);
  }

  function salvarEdicao() {
    if (!editando) return;
    const nomeLimpo = editNome.trim();
    const precoNum = Number(editPreco);
    const semTamanhos = editando.tamanhos.length === 0;
    const problemaDados = !nomeLimpo ? "Informe o nome do produto." : semTamanhos && !(precoNum > 0) ? "O preço precisa ser maior que zero." : null;
    setErroEdicao(problemaDados);
    if (problemaDados) {
      setAba(!nomeLimpo ? "basico" : "preco");
      return;
    }
    const tamanhosEditados = editTamanhos.map((t) => ({ ...(t.id ? { id: t.id } : {}), nome: t.nome.trim(), preco: Number(t.preco) }));
    if (!semTamanhos && tamanhosEditados.some((t) => !t.nome || !(t.preco > 0))) {
      setErroComplementos(null);
      setErroTamanhos("Cada tamanho precisa de nome e preço maior que zero.");
      setAba("preco");
      return;
    }
    setErroTamanhos(null);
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
        return true;
      })
      .sort((a, b) => (vendasPorProduto[b.id] ?? 0) - (vendasPorProduto[a.id] ?? 0));
  }, [produtos, busca, filtroCategoria, situacao, vendasPorProduto, estoquePorId]);

  // agrupa por categoria (ordem: as padrão, depois as que o lojista criou); dentro de cada uma, mais vendidos primeiro
  const porCategoria = useMemo(() => {
    const mapa = new Map<string, Produto[]>();
    for (const p of visiveis) {
      const c = p.categoria?.trim() || "Sem categoria";
      mapa.set(c, [...(mapa.get(c) ?? []), p]);
    }
    const ordem = [...todasCategorias, "Sem categoria"];
    return [...mapa.entries()].sort((a, b) => ordem.indexOf(a[0]) - ordem.indexOf(b[0]));
  }, [visiveis, todasCategorias]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    // os "P"/"G" sugeridos sem preço são ignorados; preço errado ou tamanho com nome próprio sem preço, não
    const tamanhoRuim = tamanhos.some((t) =>
      t.preco.trim() ? !t.nome.trim() || !(Number(t.preco) > 0) : !["", "P", "G"].includes(t.nome.trim()),
    );
    const problemaDados = !nome.trim()
      ? "Informe o nome do produto."
      : temTamanhos
        ? tamanhoRuim || tamanhosValidos.length === 0
          ? "Cada tamanho precisa de nome e preço maior que zero."
          : null
        : !(Number(preco) > 0)
          ? "O preço precisa ser maior que zero."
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

    const erro = await onAdicionar({
      nome: nome.trim(),
      categoria,
      preco: Number(preco) || 0,
      descricao,
      imagemArquivo,
      tamanhos: temTamanhos ? tamanhosValidos : [],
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
    setTemTamanhos(false);
    setTamanhos([{ nome: "P", preco: "" }, { nome: "G", preco: "" }]);
    if (inputArquivoRef.current) inputArquivoRef.current.value = "";
    setModalAberto(false);
  }

  const abrirCadastro = () => {
    setAbaNovo("basico");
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
  const usaFicha = !!editando && !!insumos?.produtos.some((p) => p.id === editando.id && p.modo === "ficha");

  function linha(p: Produto) {
    const e = estoque?.disponivel ? estoquePorId.get(p.id) : undefined;
    const pausado = !p.disponivel_hoje && !p.rascunho;
    const Principal = onEditar ? "button" : "div";
    return (
      <li key={p.id} className="flex items-center gap-2 px-3 py-2.5 sm:gap-4 sm:px-4">
        <div className="min-w-0 flex-1">
          <Principal
            {...(onEditar ? { type: "button" as const, onClick: () => iniciarEdicao(p) } : {})}
            className={cn("flex w-full min-w-0 items-center gap-3 rounded-lg text-left", onEditar && "hover:bg-admin-muted/60")}
          >
            <span className={cn("size-12 flex-none overflow-hidden rounded-lg bg-admin-muted sm:size-14", pausado && "grayscale")}>
              {p.imagem_url && (
                // eslint-disable-next-line @next/next/no-img-element -- lista admin, sem necessidade dos recursos do next/image
                <img src={p.imagem_url} alt="" className="h-full w-full object-cover" />
              )}
            </span>
            <span className="min-w-0 flex-1">
              <span className="line-clamp-2 break-words font-extrabold text-admin-foreground">{p.nome}</span>
              <span className="mt-0.5 block text-sm font-bold tabular-nums text-admin-foreground">
                {p.tamanhos.length > 0 ? p.tamanhos.map((t) => `${t.nome} ${formatMoney(precoBase(t))}`).join(" · ") : formatMoney(precoBase(p))}
              </span>
              {(p.grupos?.length ?? 0) > 0 && (
                <span className="block text-xs text-admin-muted-foreground">
                  {p.grupos!.length} grupo{p.grupos!.length === 1 ? "" : "s"} de complementos
                </span>
              )}
              <span className="mt-1 flex flex-wrap gap-1 empty:hidden">
                {p.rascunho && <Selo cor={FUNDO_SITUACAO.pendente}>Rascunho do iFood</Selo>}
                {faltaIngrediente.has(p.id) && !p.rascunho && <Selo cor={FUNDO_SITUACAO.erro}>Sem ingrediente</Selo>}
                {emPromocao(p) && <Selo cor={FUNDO_SITUACAO.pronto}>Em promoção</Selo>}
                {ifood?.vinculados.includes(p.id) && <Selo cor="bg-admin-muted text-admin-muted-foreground">No iFood</Selo>}
              </span>
            </span>
          </Principal>
          {e?.ativo && (
            <button type="button" onClick={() => iniciarEdicao(p, "estoque")} aria-label={`Abrir estoque de ${p.nome}`} className="ml-[60px] flex min-h-9 items-center gap-2 rounded-lg px-1 text-left hover:bg-admin-muted sm:ml-[68px]">
              <span className="text-sm font-extrabold tabular-nums text-admin-foreground">{e.previsao.disponivel} un.</span>
              <SeloSituacao situacao={e.previsao.situacao} />
            </button>
          )}
          {p.rascunho && onPublicar && (
            <Button size="sm" variant="outline" className="ml-[60px] mt-1 sm:ml-[68px]" onClick={() => onPublicar(p.id)}>
              Publicar
            </Button>
          )}
        </div>
        <label className="flex min-h-11 flex-none cursor-pointer flex-col items-center justify-center gap-1 sm:w-20">
          <Switch aria-label={`${p.nome}: disponível hoje`} checked={p.disponivel_hoje} onCheckedChange={() => onToggleDisponivel(p.id)} />
          <span className={cn("text-[11px] font-bold", p.disponivel_hoje ? "text-sit-pronto" : "text-sit-erro")}>{p.disponivel_hoje ? "Disponível" : "Pausado"}</span>
        </label>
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
                <UploadCloud /> {ifood.vinculados.includes(p.id) ? "Atualizar no iFood" : "Enviar ao iFood"}
              </DropdownMenuItem>
            )}
            <DropdownMenuSeparator />
            <DropdownMenuItem className="text-admin-destructive" onSelect={() => setRemovendo(p)}>
              <Trash2 /> Remover
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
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
                      iFood <ChevronDown />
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
              <Button className="h-11" onClick={abrirCadastro}>
                <Plus /> Cadastrar produto
              </Button>
            </div>
          }
        />

        {onPublicar && contagemSituacao.rascunhos > 0 && (
          <p className={cn("rounded-lg px-4 py-2.5 text-sm font-semibold", FUNDO_SITUACAO.pendente)}>
            {contagemSituacao.rascunhos} {contagemSituacao.rascunhos === 1 ? "produto importado do iFood aguarda publicação: os clientes ainda não veem." : "produtos importados do iFood aguardam publicação: os clientes ainda não veem."}{" "}
            <button type="button" className="min-h-9 font-extrabold underline" onClick={() => setSituacao("rascunhos")}>
              Ver rascunhos
            </button>
          </p>
        )}

        {produtos.length === 0 ? (
          <Panel>
            <EmptyState illustration="menu" title="Monte seu primeiro cardápio" description='Toque em "Cadastrar produto" pra adicionar o primeiro.' action={<Button variant="outline" className="h-11" onClick={abrirCadastro}><Plus /> Cadastrar produto</Button>} />
          </Panel>
        ) : (
          <>
            <div className="space-y-2">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                <SearchBox placeholder="Buscar produto" value={busca} onChange={setBusca} />
                <select aria-label="Filtrar por categoria" value={filtroCategoria} onChange={(e) => setFiltroCategoria(e.target.value)} className={cn(campoSelect, "sm:w-52 lg:hidden")}>
                  <option>Todas</option>
                  {todasCategorias.map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </select>
              </div>
              <Chips
                rotulo="Filtrar por situação"
                valor={situacao}
                onChange={(v) => setSituacao(v === situacao ? "todos" : v)}
                itens={(
                  [
                    { valor: "todos", rotulo: "Todos", contador: contagemSituacao.todos },
                    { valor: "disponiveis", rotulo: "Disponíveis", contador: contagemSituacao.disponiveis },
                    { valor: "pausados", rotulo: "Pausados", contador: contagemSituacao.pausados },
                    { valor: "estoque", rotulo: "Repor", contador: contagemSituacao.estoque },
                    { valor: "rascunhos", rotulo: "Rascunhos", contador: contagemSituacao.rascunhos },
                  ] as { valor: FiltroSituacao; rotulo: string; contador: number }[]
                ).filter((i) => i.valor === "todos" || i.valor === "disponiveis" || i.valor === situacao || i.contador > 0)}
              />
            </div>

            <div className="lg:grid lg:grid-cols-[13rem_minmax(0,1fr)] lg:items-start lg:gap-4">
              <nav aria-label="Categorias" className="sticky top-20 hidden max-h-[70vh] space-y-1 overflow-y-auto lg:block">
                {["Todas", ...todasCategorias.filter((c) => contagemCategorias.has(c) || c === filtroCategoria), ...(contagemCategorias.has("Sem categoria") ? ["Sem categoria"] : [])].map((c) => (
                  <button
                    key={c}
                    type="button"
                    aria-pressed={filtroCategoria === c}
                    onClick={() => setFiltroCategoria(c)}
                    className={cn("flex min-h-10 w-full items-center justify-between gap-2 rounded-lg px-3 text-left text-sm font-bold", filtroCategoria === c ? "bg-admin-foreground text-admin-card" : "text-admin-muted-foreground hover:bg-admin-muted")}
                  >
                    <span className="truncate">{c}</span>
                    <span className="tabular-nums">{c === "Todas" ? produtos.length : (contagemCategorias.get(c) ?? 0)}</span>
                  </button>
                ))}
              </nav>

              {visiveis.length === 0 ? (
                <Panel>
                  <EmptyState illustration="menu" title="Nada encontrado" description="Ajuste a busca, a categoria ou a situação." />
                </Panel>
              ) : (
                <div className="min-w-0 space-y-3">
                  {porCategoria.map(([nomeCategoria, lista]) => {
                    const fechada = recolhidas.has(nomeCategoria);
                    return (
                      <Panel key={nomeCategoria} className="overflow-hidden">
                        <h2>
                          <button type="button" aria-expanded={!fechada} onClick={() => alternarCategoria(nomeCategoria)} className="flex min-h-11 w-full items-center gap-2 border-b border-admin-border px-4 text-left hover:bg-admin-muted/60">
                            <ChevronDown className={cn("size-4 flex-none transition-transform", fechada && "-rotate-90")} />
                            <span className="min-w-0 flex-1 truncate text-base font-extrabold text-admin-foreground">{nomeCategoria}</span>
                            <span className="text-xs font-bold text-admin-muted-foreground">
                              {lista.filter((x) => x.disponivel_hoje).length}/{lista.length} disponíveis
                            </span>
                          </button>
                        </h2>
                        {!fechada && <ul className="divide-y divide-admin-border">{lista.map(linha)}</ul>}
                      </Panel>
                    );
                  })}
                </div>
              )}
            </div>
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
            <DialogDescription>Aparece no cardápio assim que for cadastrado.</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
            <div className="px-4 pt-2 sm:px-6 [&>[role=tablist]]:overflow-y-hidden [&>[role=tablist]]:[scrollbar-width:none]">
              <Abas itens={[{ valor: "basico", rotulo: "Básico" }, { valor: "preco", rotulo: "Preço e opções" }]} valor={abaNovo} onChange={(v) => setAbaNovo(v as "basico" | "preco")} />
            </div>
            <div className={CORPO}>
              <div className={cn(abaNovo !== "basico" && "hidden")}>
                <CamposBasicos foto={preview} onFoto={setImagemArquivo} nome={nome} onNome={setNome} categoria={categoria} onCategoria={setCategoria} categoriasSugeridas={todasCategorias} descricao={descricao} onDescricao={setDescricao} inputRef={inputArquivoRef} />
              </div>
              <div className={cn("space-y-4", abaNovo !== "preco" && "hidden")}>
                {!temTamanhos && (
                  <div>
                    <label htmlFor="preco" className={rotuloCampo}>Preço (R$)</label>
                    <Input id="preco" type="number" step="0.01" value={preco} onChange={(e) => setPreco(e.target.value)} placeholder="24.90" />
                  </div>
                )}
                <label className="flex min-h-11 cursor-pointer items-center justify-between gap-3 rounded-lg bg-admin-muted px-3 py-2.5">
                  <span>
                    <span className="block text-sm font-semibold text-admin-foreground">Tem tamanhos diferentes?</span>
                    <span className="block text-xs text-admin-muted-foreground">Ex: P, M e G, cada um com seu preço</span>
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
                    />
                    <Erro>{erroNovosComplementos}</Erro>
                  </div>
                )}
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
              <DialogTitle className="truncate">{atual.nome}</DialogTitle>
              <DialogDescription>
                {emPromocao(editando) ? "Em promoção: aqui você altera o preço normal, e o desconto continua sendo aplicado." : "Editar produto"}
              </DialogDescription>
            </DialogHeader>
            {atual.rascunho && onPublicar && (
              <div className={cn("mx-4 mt-2 flex flex-wrap items-center justify-between gap-2 rounded-lg px-3 py-2 text-sm font-semibold sm:mx-6", FUNDO_SITUACAO.pendente)}>
                Rascunho do iFood: os clientes ainda não veem.
                <Button size="sm" variant="outline" onClick={() => onPublicar(atual.id)}>Publicar</Button>
              </div>
            )}
            <div className="px-4 pt-2 sm:px-6 [&>[role=tablist]]:overflow-y-hidden [&>[role=tablist]]:[scrollbar-width:none]">
              <Abas
                itens={[
                  { valor: "basico", rotulo: "Básico" },
                  { valor: "preco", rotulo: "Preço e opções" },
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
                  <CamposBasicos foto={editImagemUrl ?? editando.imagem_url ?? null} onFoto={setEditImagem} nome={editNome} onNome={setEditNome} categoria={editCategoria} onCategoria={setEditCategoria} categoriasSugeridas={todasCategorias} descricao={editDescricao} onDescricao={setEditDescricao} />
                  <div className="border-t border-admin-border pt-4">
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
                  {editando.tamanhos.length === 0 ? (
                    <div>
                      <label htmlFor="edit-preco" className={rotuloCampo}>Preço (R$)</label>
                      <Input id="edit-preco" type="number" step="0.01" value={editPreco} onChange={(e) => setEditPreco(e.target.value)} />
                    </div>
                  ) : (
                    <div className="space-y-2">
                      <span className={rotuloCampo}>Tamanhos e preços</span>
                      {editTamanhos.map((t, i) => (
                        <LinhaTamanho
                          key={t.id ?? `novo-${i}`}
                          nome={t.nome}
                          preco={t.preco}
                          onNome={(v) => setEditTamanhos((a) => a.map((x, j) => (j === i ? { ...x, nome: v } : x)))}
                          onPreco={(v) => setEditTamanhos((a) => a.map((x, j) => (j === i ? { ...x, preco: v } : x)))}
                          // tamanho já salvo não se apaga (pedidos antigos dependem dele); só o que acabou de ser adicionado
                          onRemover={t.id ? undefined : () => setEditTamanhos((a) => a.filter((_, j) => j !== i))}
                        />
                      ))}
                      <Button type="button" variant="outline" className="h-11" onClick={() => setEditTamanhos((a) => [...a, { nome: "", preco: "" }])}>
                        <Plus /> Adicionar tamanho
                      </Button>
                      <Erro>{erroTamanhos}</Erro>
                    </div>
                  )}
                  {comComplementos && (
                    <div className="space-y-2 border-t border-admin-border pt-4">
                      <ComplementosEditor
                        grupos={editGrupos}
                        onChange={(g) => {
                          setEditGrupos(g);
                          setErroComplementos(null);
                        }}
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
                    <span className="text-base font-extrabold">iFood</span>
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
              <div className={RODAPE}>
                <div className="mr-auto min-w-0">
                  {erroEdicao ? <Erro>{erroEdicao}</Erro> : alterado && <p className="text-xs font-bold text-sit-pendente">Alterações não salvas</p>}
                </div>
                <Button variant="outline" className="h-11" onClick={fecharEdicao}>
                  Cancelar
                </Button>
                <Button className="h-11" onClick={salvarEdicao}>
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
