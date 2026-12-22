"use client";

// Visual novo (portado do protótipo Lovable "MesaViva", ver CLAUDE.md).
// Props inalteradas em relação à versão antiga (PhoneShell): continua
// recebendo dado real via AdminCardapioSupabase, ou mock via
// AdminCardapioMock, sem precisar mexer nesses dois wrappers.
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useParams } from "next/navigation";
import { Boxes, Pencil, Plus, Trash2, UploadCloud } from "lucide-react";
import { EstoqueProduto } from "@/components/admin/estoque/EstoqueProduto";
import { SeloSituacao } from "@/components/admin/estoque/SeloSituacao";
import { FichaTecnica } from "@/components/admin/insumos/FichaTecnica";
import type { DadosInsumos } from "@/lib/insumos/tipos";
import { semIngredienteParaVender } from "@/lib/insumos/disponibilidade";
import type { DadosEstoque, ProdutoEstoque } from "@/lib/estoque/tipos";
import { AppShell } from "@/components/admin/mesaviva/app-shell";
import { ConfirmarExclusao } from "@/components/admin/mesaviva/confirmar-exclusao";
import { EmptyState, PageHeader, Panel, PanelHeader, SearchBox } from "@/components/admin/mesaviva/shared";
import { Button } from "@/components/ui/shadcn/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/shadcn/dialog";
import { Input } from "@/components/ui/shadcn/input";
import { Switch } from "@/components/ui/shadcn/switch";
import { formatMoney } from "@/lib/format";
import { cn } from "@/lib/cn";
import type { Produto } from "@/lib/types";
import { paraRascunho, validarGrupos, type GrupoRascunho } from "@/lib/complementos";
import { ComplementosEditor } from "./ComplementosEditor";
import { BarraIfood, BotaoIfoodProduto, DialogoCardapioIfood, DialogoEnviarIfood, DialogoEnviarTodos, DialogoLoteIfood } from "./IfoodCardapio";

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

const fieldClass =
  "w-full rounded-md border border-admin-input bg-admin-card px-3 py-2 text-sm text-admin-foreground placeholder:text-admin-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-admin-ring";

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
  const [aba, setAba] = useState<"dados" | "estoque" | "ficha">("dados");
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

  function iniciarEdicao(p: Produto, abaInicial: "dados" | "estoque" = "dados") {
    setAba(abaInicial);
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
    if (problemaDados) return;
    const tamanhosEditados = editTamanhos.map((t) => ({ ...(t.id ? { id: t.id } : {}), nome: t.nome.trim(), preco: Number(t.preco) }));
    if (!semTamanhos && tamanhosEditados.some((t) => !t.nome || !(t.preco > 0))) {
      setErroComplementos(null);
      setErroTamanhos("Cada tamanho precisa de nome e preço maior que zero.");
      return;
    }
    setErroTamanhos(null);
    if (comComplementos) {
      const problema = validarGrupos(editGrupos);
      if (problema) {
        setErroComplementos(problema);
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
    if (problemaDados) return;

    if (comComplementos) {
      const problema = validarGrupos(novosGrupos);
      if (problema) {
        setErroNovosComplementos(problema);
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

  return (
    <AppShell lojaSlug={lojaSlug} nomeLoja={nomeLoja}>
      <div className="space-y-6">
        <PageHeader
          title="Cardápio"
          description="O que está à venda hoje, com um toque."
          action={
            <Button className="h-11" onClick={() => setModalAberto(true)}>
              <Plus /> Cadastrar produto
            </Button>
          }
        />

        {ifood && <BarraIfood onVer={() => setIfoodVer(true)} onLote={() => setIfoodLote(true)} onEnviarTodos={() => setIfoodTodos(true)} faltam={produtos.filter((p) => p.ativo !== false && !p.rascunho && !ifood.vinculados.includes(p.id)).length} />}

        {onPublicar && contagemSituacao.rascunhos > 0 && (
          <div className="flex flex-col gap-3 rounded-xl border border-admin-warning/30 bg-admin-warning-soft p-4 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm text-admin-warning-foreground">
              <b>
                {contagemSituacao.rascunhos} {contagemSituacao.rascunhos === 1 ? "produto importado do iFood aguarda" : "produtos importados do iFood aguardam"} publicação.
              </b>{" "}
              Seus clientes ainda não veem {contagemSituacao.rascunhos === 1 ? "esse produto" : "esses produtos"}.
            </p>
            <Button className="h-11 shrink-0" onClick={() => setSituacao("rascunhos")}>
              <UploadCloud /> Ver rascunhos
            </Button>
          </div>
        )}

        {produtos.length > 0 && (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {(
              [
                ["Disponíveis hoje", contagemSituacao.disponiveis, "", "disponiveis"],
                ["Pausados hoje", contagemSituacao.pausados, "", "pausados"],
                ["Precisam repor", contagemSituacao.estoque, contagemSituacao.estoque > 0 ? "text-admin-warning-foreground" : "", "estoque"],
                ["Rascunhos", contagemSituacao.rascunhos, "", "rascunhos"],
              ] as [string, number, string, FiltroSituacao][]
            ).map(([rotulo, valor, tom, filtro]) => (
              <button
                key={rotulo}
                type="button"
                onClick={() => setSituacao(situacao === filtro ? "todos" : filtro)}
                aria-pressed={situacao === filtro}
                className={cn(
                  "rounded-xl border bg-admin-card px-4 py-3 text-left shadow-[0_1px_2px_oklch(0.22_0.018_25/6%)] transition-colors hover:border-admin-primary/40",
                  situacao === filtro ? "border-admin-primary ring-2 ring-admin-primary/15" : "border-admin-border",
                )}
              >
                <p className="text-xs font-bold text-admin-muted-foreground">{rotulo}</p>
                <p className={cn("mt-1 text-2xl font-extrabold tabular-nums", tom)}>{valor}</p>
              </button>
            ))}
          </div>
        )}

        <Panel>
          <PanelHeader eyebrow="Seu cardápio" title="Produtos cadastrados" description={`${produtos.length} produto${produtos.length === 1 ? "" : "s"}`} />
          {produtos.length > 0 && (
            <div className="space-y-3 border-b border-admin-border p-4">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                <SearchBox placeholder="Buscar produto" value={busca} onChange={setBusca} />
                <select aria-label="Filtrar por categoria" value={filtroCategoria} onChange={(e) => setFiltroCategoria(e.target.value)} className={cn(fieldClass, "sm:w-52")}>
                  <option>Todas</option>
                  {todasCategorias.map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </select>
              </div>
            </div>
          )}
          {produtos.length === 0 ? (
            <EmptyState illustration="menu" title="Monte seu primeiro cardápio" description='Toque em "Cadastrar produto" pra adicionar o primeiro.' action={<Button className="h-11" onClick={() => setModalAberto(true)}><Plus /> Cadastrar produto</Button>} />
          ) : visiveis.length === 0 ? (
            <EmptyState illustration="menu" title="Nada encontrado" description="Ajuste a busca, a categoria ou a situação." />
          ) : (
            <div>
              {porCategoria.map(([nomeCategoria, lista]) => (
                <section key={nomeCategoria} aria-label={nomeCategoria}>
                  <h3 className="flex items-baseline justify-between border-b border-admin-border bg-admin-muted/60 px-5 py-2.5 text-base font-extrabold text-admin-foreground">
                    {nomeCategoria}
                    <span className="text-xs font-bold text-admin-muted-foreground">
                      {lista.filter((x) => x.disponivel_hoje).length}/{lista.length} disponíveis
                    </span>
                  </h3>
                  <div className="divide-y divide-admin-border border-b border-admin-border last:border-b-0">
              {lista.map((p) => (
                <div key={p.id} className={cn("flex flex-wrap items-center gap-3 px-4 py-3 sm:px-5 sm:py-4", !p.disponivel_hoje && !p.rascunho && "bg-admin-muted/40")}>
                  <div className={cn("size-14 flex-none overflow-hidden rounded-lg bg-admin-muted", !p.imagem_url && "bg-gradient-to-br from-admin-primary/40 to-admin-primary", !p.disponivel_hoje && !p.rascunho && "grayscale")}>
                    {p.imagem_url && (
                      // eslint-disable-next-line @next/next/no-img-element -- lista admin, sem necessidade dos recursos do next/image
                      <img src={p.imagem_url} alt={p.nome} className="h-full w-full object-cover" />
                    )}
                  </div>
                  <div className="min-w-[8rem] flex-1">
                    <p className="truncate font-extrabold text-admin-foreground">
                      {p.nome}
                      {p.rascunho && (
                        <span className="ml-2 rounded-full bg-admin-warning-soft px-2 py-0.5 text-[11px] font-bold text-admin-warning-foreground">
                          Rascunho do iFood
                        </span>
                      )}
                      {faltaIngrediente.has(p.id) && !p.rascunho && (
                        <span className="rounded-full bg-admin-destructive-soft px-2 py-0.5 text-[11px] font-bold text-admin-destructive">Sem ingrediente</span>
                      )}
                      {!p.disponivel_hoje && !p.rascunho && (
                        <span className="ml-2 rounded-full bg-admin-muted px-2 py-0.5 text-[11px] font-bold text-admin-muted-foreground">Pausado hoje</span>
                      )}
                      {emPromocao(p) && (
                        <span className="ml-2 rounded-full bg-admin-success-soft px-2 py-0.5 text-[11px] font-bold text-admin-success">Em promoção</span>
                      )}
                    </p>
                    <p className="mt-0.5 truncate text-xs text-admin-muted-foreground">
                      <b className="tabular-nums text-admin-foreground">
                        {p.tamanhos.length > 0 ? p.tamanhos.map((t) => `${t.nome} ${formatMoney(precoBase(t))}`).join(" · ") : formatMoney(precoBase(p))}
                      </b>
                      {(p.grupos?.length ?? 0) > 0 && ` · ${p.grupos!.length} grupo${p.grupos!.length === 1 ? "" : "s"} de complementos`}
                    </p>
                  </div>
                  {estoque?.disponivel && (
                    estoquePorId.get(p.id)?.ativo ? (
                      <button
                        type="button"
                        onClick={() => iniciarEdicao(p, "estoque")}
                        aria-label={`Abrir estoque de ${p.nome}`}
                        className="flex min-h-11 flex-none items-center gap-2 rounded-lg px-2 text-left hover:bg-admin-muted"
                      >
                        <span className="text-sm font-extrabold tabular-nums text-admin-foreground">{estoquePorId.get(p.id)!.previsao.disponivel} un.</span>
                        <SeloSituacao situacao={estoquePorId.get(p.id)!.previsao.situacao} />
                      </button>
                    ) : (
                      <Button variant="ghost" size="icon" aria-label={`Controlar estoque de ${p.nome}`} title="Controlar estoque" onClick={() => iniciarEdicao(p, "estoque")}>
                        <Boxes className="size-4" />
                      </Button>
                    )
                  )}
                  <div className="ml-auto flex flex-none items-center gap-1 sm:gap-2">
                  {p.rascunho && onPublicar && (
                    <Button size="sm" className="flex-none" onClick={() => onPublicar(p.id)}>
                      Publicar
                    </Button>
                  )}
                  {ifood && !p.rascunho && <BotaoIfoodProduto nome={p.nome} noIfood={ifood.vinculados.includes(p.id)} onClick={() => setIfoodEnviar(p)} />}
                  {onEditar && (
                    <Button variant="ghost" size="icon" aria-label="Editar" onClick={() => iniciarEdicao(p)}>
                      <Pencil className="size-4" />
                    </Button>
                  )}
                  <span className="hidden w-24 flex-none text-right text-xs font-bold text-admin-muted-foreground lg:block">
                    {p.disponivel_hoje ? "Disponível hoje" : "Pausado"}
                  </span>
                  <Switch aria-label="Disponível hoje" checked={p.disponivel_hoje} onCheckedChange={() => onToggleDisponivel(p.id)} />
                  <Button variant="ghost" size="icon" aria-label="Remover" className="text-admin-destructive" onClick={() => setRemovendo(p)}>
                    <Trash2 className="size-4" />
                  </Button>
                  </div>
                </div>
              ))}
                  </div>
                </section>
              ))}
            </div>
          )}
        </Panel>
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
        <DialogContent className="max-h-[92vh] max-w-3xl overflow-y-auto">
          <DialogHeader className="text-left">
            <DialogTitle>Cadastrar produto</DialogTitle>
            <DialogDescription>Aparece no cardápio assim que for cadastrado.</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSubmit} className="grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="mb-1.5 block text-xs font-bold text-admin-muted-foreground">Foto do produto</label>
              <button
                type="button"
                onClick={() => inputArquivoRef.current?.click()}
                className="relative h-24 w-24 overflow-hidden rounded-md border-2 border-dashed border-admin-border bg-admin-muted transition-colors hover:border-admin-primary/60"
              >
                {preview ? (
                  // eslint-disable-next-line @next/next/no-img-element -- preview local (blob:), next/image não serve blob URL
                  <img src={preview} alt="Prévia da foto" className="h-full w-full object-cover" />
                ) : (
                  <span className="flex h-full items-center justify-center px-2 text-center text-[11px] font-bold text-admin-muted-foreground">
                    Escolher foto
                  </span>
                )}
              </button>
              <input
                ref={inputArquivoRef}
                type="file"
                accept="image/*"
                onChange={(e) => setImagemArquivo(e.target.files?.[0] ?? null)}
                className="hidden"
              />
            </div>

            <div>
              <label htmlFor="nome" className="mb-1.5 block text-xs font-bold text-admin-muted-foreground">
                Nome do produto
              </label>
              <Input id="nome" value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Ex: Burger Vegano" />
            </div>

            <div>
              <label htmlFor="categoria" className="mb-1.5 block text-xs font-bold text-admin-muted-foreground">
                Categoria
              </label>
              <Input id="categoria" list="categorias-cardapio" value={categoria} onChange={(e) => setCategoria(e.target.value)} placeholder="Escolha ou digite uma nova" />
              <datalist id="categorias-cardapio">
                {todasCategorias.map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
            </div>

            <div className="flex items-center justify-between rounded-md bg-admin-muted px-3 py-2.5 sm:col-span-2">
              <div>
                <span className="block text-sm font-semibold text-admin-foreground">Tem tamanhos diferentes?</span>
                <span className="block text-xs text-admin-muted-foreground">Ex: P, M e G, cada um com seu preço</span>
              </div>
              <Switch aria-label="Produto com tamanhos" checked={temTamanhos} onCheckedChange={() => setTemTamanhos((v) => !v)} />
            </div>

            {temTamanhos ? (
              <div className="flex flex-col gap-2.5 sm:col-span-2">
                {tamanhos.map((t, i) => (
                  <div key={i} className="flex items-center gap-2">
                    <Input
                      value={t.nome}
                      onChange={(e) => atualizarTamanho(i, "nome", e.target.value)}
                      placeholder="Nome (P, M, G...)"
                      className="w-28"
                    />
                    <Input
                      type="number"
                      step="0.01"
                      value={t.preco}
                      onChange={(e) => atualizarTamanho(i, "preco", e.target.value)}
                      placeholder="Preço (R$)"
                      className="flex-1"
                    />
                    <Button type="button" variant="outline" size="icon" aria-label="Remover tamanho" className="text-admin-destructive" onClick={() => removerLinhaTamanho(i)}>
                      <Trash2 className="size-4" />
                    </Button>
                  </div>
                ))}
                <button type="button" onClick={() => setTamanhos((atual) => [...atual, { nome: "", preco: "" }])} className="self-start text-xs font-bold text-admin-primary underline">
                  + Adicionar tamanho
                </button>
              </div>
            ) : (
              <div>
                <label htmlFor="preco" className="mb-1.5 block text-xs font-bold text-admin-muted-foreground">
                  Preço (R$)
                </label>
                <Input id="preco" type="number" step="0.01" value={preco} onChange={(e) => setPreco(e.target.value)} placeholder="24.90" />
              </div>
            )}

            <div className="sm:col-span-2">
              <label htmlFor="descricao" className="mb-1.5 block text-xs font-bold text-admin-muted-foreground">
                Descrição (opcional)
              </label>
              <textarea
                id="descricao"
                value={descricao}
                onChange={(e) => setDescricao(e.target.value)}
                placeholder="Ex: Pão brioche, queijo cheddar e molho da casa"
                rows={2}
                className={cn(fieldClass, "resize-none")}
              />
            </div>

            {comComplementos && (
              <div className="space-y-2 sm:col-span-2">
                <ComplementosEditor
                  grupos={novosGrupos}
                  onChange={(g) => {
                    setNovosGrupos(g);
                    setErroNovosComplementos(null);
                  }}
                />
                {erroNovosComplementos && (
                  <p role="alert" className="text-sm font-medium text-admin-destructive">
                    {erroNovosComplementos}
                  </p>
                )}
              </div>
            )}

            <p className="text-xs text-admin-muted-foreground sm:col-span-2">
              Quer controlar as unidades? Depois de cadastrar, abra o produto na aba Estoque.
            </p>

            {erroCadastro && (
              <p role="alert" className="text-sm font-medium text-admin-destructive sm:col-span-2">
                {erroCadastro}
              </p>
            )}

            <DialogFooter className="gap-2 sm:col-span-2">
              <Button type="button" variant="outline" className="h-11" onClick={() => setModalAberto(false)}>
                Cancelar
              </Button>
              <Button type="submit" disabled={enviando} className="h-11">
                <Plus /> {enviando ? "Cadastrando..." : "Cadastrar produto"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={!!editando} onOpenChange={(v) => !v && setEditando(null)}>
        {editando && (
          <DialogContent className="max-h-[92vh] max-w-xl grid-cols-[minmax(0,1fr)] overflow-y-auto">
            <DialogHeader className="text-left">
              <DialogTitle>Editar produto</DialogTitle>
              <DialogDescription>
                {emPromocao(editando) ? "Este produto está em promoção: aqui você altera o preço normal, e o desconto continua sendo aplicado." : "Altere os dados e salve."}
              </DialogDescription>
            </DialogHeader>
            {estoque && (
              <div role="tablist" className="flex border-b border-admin-border sm:gap-1">
                {([["dados", "Dados do produto"], ["estoque", "Estoque"], ["ficha", "Ficha técnica"]] as const).filter(([k]) => k !== "ficha" || insumos).map(([k, rotulo]) => (
                  <button
                    key={k}
                    type="button"
                    role="tab"
                    aria-selected={aba === k}
                    onClick={() => setAba(k)}
                    className={cn("-mb-px min-h-11 border-b-2 px-2 text-[13px] font-bold leading-tight sm:px-3 sm:text-sm", aba === k ? "border-admin-primary text-admin-primary" : "border-transparent text-admin-muted-foreground")}
                  >
                    {rotulo}
                  </button>
                ))}
              </div>
            )}
            {aba === "ficha" && insumos ? (
              <FichaTecnica key={editando.id} produtoId={editando.id} dados={insumos} />
            ) : aba === "estoque" && estoque ? (
              insumos?.produtos.some((p) => p.id === editando.id && p.modo === "ficha") ? (
                <p className="text-sm text-admin-muted-foreground">Este produto consome os ingredientes pela ficha técnica. Para voltar a contar unidades, troque o controle na aba Ficha técnica.</p>
              ) : estoquePorId.has(editando.id) ? (
                <EstoqueProduto produto={estoquePorId.get(editando.id)!} />
              ) : (
                <p className="text-sm text-admin-muted-foreground">
                  {estoque.disponivel ? "Recarregue a página para controlar o estoque deste produto." : "O controle de estoque não está disponível no momento."}
                </p>
              )
            ) : (
            <>
            <div className="grid gap-4">
              <div>
                <span className="mb-1.5 block text-xs font-bold text-admin-muted-foreground">Foto</span>
                <label className="flex cursor-pointer items-center gap-3">
                  <span className="size-16 flex-none overflow-hidden rounded-md bg-admin-muted">
                    {(editImagemUrl || editando.imagem_url) && (
                      // eslint-disable-next-line @next/next/no-img-element -- prévia local/lista admin
                      <img src={editImagemUrl ?? (editando.imagem_url as string)} alt="Foto do produto" className="h-full w-full object-cover" />
                    )}
                  </span>
                  <span className="text-sm font-bold text-admin-primary underline">Trocar foto</span>
                  <input type="file" accept="image/*" className="hidden" onChange={(e) => setEditImagem(e.target.files?.[0] ?? null)} />
                </label>
              </div>
              <div>
                <label htmlFor="edit-nome" className="mb-1.5 block text-xs font-bold text-admin-muted-foreground">
                  Nome do produto
                </label>
                <Input id="edit-nome" value={editNome} onChange={(e) => setEditNome(e.target.value)} />
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="edit-categoria" className="mb-1.5 block text-xs font-bold text-admin-muted-foreground">
                    Categoria
                  </label>
                  <Input id="edit-categoria" list="categorias-cardapio" value={editCategoria} onChange={(e) => setEditCategoria(e.target.value)} />
                </div>
                {editando.tamanhos.length === 0 && (
                  <div>
                    <label htmlFor="edit-preco" className="mb-1.5 block text-xs font-bold text-admin-muted-foreground">
                      Preço (R$)
                    </label>
                    <Input id="edit-preco" type="number" step="0.01" value={editPreco} onChange={(e) => setEditPreco(e.target.value)} />
                  </div>
                )}
              </div>
              {editando.tamanhos.length > 0 && (
                <div className="space-y-2">
                  <span className="block text-xs font-bold text-admin-muted-foreground">Tamanhos e preços</span>
                  {editTamanhos.map((t, i) => (
                    <div key={t.id ?? `novo-${i}`} className="flex items-center gap-2">
                      <Input
                        aria-label="Nome do tamanho"
                        value={t.nome}
                        onChange={(e) => setEditTamanhos((a) => a.map((x, j) => (j === i ? { ...x, nome: e.target.value } : x)))}
                        placeholder="Nome (P, M, G...)"
                        className="w-28"
                      />
                      <Input
                        aria-label="Preço do tamanho"
                        type="number"
                        step="0.01"
                        value={t.preco}
                        onChange={(e) => setEditTamanhos((a) => a.map((x, j) => (j === i ? { ...x, preco: e.target.value } : x)))}
                        placeholder="Preço (R$)"
                        className="flex-1"
                      />
                      {/* tamanho já salvo não se apaga (pedidos antigos dependem dele); só o que acabou de ser adicionado */}
                      {!t.id && (
                        <Button type="button" variant="outline" size="icon" aria-label="Remover tamanho" className="text-admin-destructive" onClick={() => setEditTamanhos((a) => a.filter((_, j) => j !== i))}>
                          <Trash2 className="size-4" />
                        </Button>
                      )}
                    </div>
                  ))}
                  <button type="button" onClick={() => setEditTamanhos((a) => [...a, { nome: "", preco: "" }])} className="text-xs font-bold text-admin-primary underline">
                    + Adicionar tamanho
                  </button>
                  {erroTamanhos && (
                    <p role="alert" className="text-sm font-medium text-admin-destructive">
                      {erroTamanhos}
                    </p>
                  )}
                </div>
              )}
              <div>
                <label htmlFor="edit-descricao" className="mb-1.5 block text-xs font-bold text-admin-muted-foreground">
                  Descrição
                </label>
                <textarea id="edit-descricao" value={editDescricao} onChange={(e) => setEditDescricao(e.target.value)} rows={3} className={cn(fieldClass, "resize-none")} />
              </div>
              {comComplementos && (
                <>
                  <ComplementosEditor
                    grupos={editGrupos}
                    onChange={(g) => {
                      setEditGrupos(g);
                      setErroComplementos(null);
                    }}
                  />
                  {erroComplementos && (
                    <p role="alert" className="text-sm font-medium text-admin-destructive">
                      {erroComplementos}
                    </p>
                  )}
                </>
              )}
            </div>
            <DialogFooter className="sticky -bottom-6 -mx-6 -mb-6 gap-2 border-t border-admin-border bg-admin-card px-6 py-3">
              {erroEdicao && (
                <p role="alert" className="self-center text-sm font-medium text-admin-destructive sm:mr-auto">
                  {erroEdicao}
                </p>
              )}
              <Button variant="outline" className="h-11" onClick={() => setEditando(null)}>
                Cancelar
              </Button>
              <Button className="h-11" onClick={salvarEdicao}>
                Salvar
              </Button>
            </DialogFooter>
            </>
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
