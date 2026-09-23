"use client";

// Visual novo (portado do protótipo Lovable "MesaViva", ver CLAUDE.md).
// Props inalteradas em relação à versão antiga (PhoneShell): continua
// recebendo dado real via AdminCardapioSupabase, ou mock via
// AdminCardapioMock, sem precisar mexer nesses dois wrappers.
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useParams } from "next/navigation";
import { Check, Pencil, Plus, Trash2, X } from "lucide-react";
import { AppShell } from "@/components/admin/mesaviva/app-shell";
import { EmptyState, PageHeader, Panel, PanelHeader } from "@/components/admin/mesaviva/shared";
import { Button } from "@/components/ui/shadcn/button";
import { Input } from "@/components/ui/shadcn/input";
import { Switch } from "@/components/ui/shadcn/switch";
import { formatMoney } from "@/lib/format";
import { cn } from "@/lib/cn";
import type { Produto } from "@/lib/types";

const categorias = ["Lanches", "Pratos", "Espetinhos", "Porções", "Bebidas", "Sobremesas", "Promoções"];

export interface NovoProdutoInput {
  nome: string;
  categoria: string;
  preco: number;
  descricao: string;
  imagemArquivo: File | null;
  tamanhos: { nome: string; preco: number }[];
}

interface TamanhoRascunho {
  nome: string;
  preco: string;
}

const fieldClass =
  "w-full rounded-md border border-admin-input bg-admin-card px-3 py-2 text-sm text-admin-foreground placeholder:text-admin-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-admin-ring";

export function AdminCardapioView({
  nomeLoja,
  produtos,
  onAdicionar,
  onToggleDisponivel,
  onRemover,
  onEditar,
  enviando = false,
}: {
  nomeLoja: string;
  produtos: Produto[];
  onAdicionar: (input: NovoProdutoInput) => void;
  onToggleDisponivel: (id: string) => void;
  onRemover: (id: string) => void;
  // opcional: sem ele (modo mock) a edição rápida não aparece
  onEditar?: (id: string, campos: { nome: string; preco?: number }) => void;
  enviando?: boolean;
}) {
  const { lojaSlug } = useParams<{ lojaSlug: string }>();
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
  const [editandoId, setEditandoId] = useState<string | null>(null);
  const [editNome, setEditNome] = useState("");
  const [editPreco, setEditPreco] = useState("");
  const inputArquivoRef = useRef<HTMLInputElement>(null);

  const preview = useMemo(() => (imagemArquivo ? URL.createObjectURL(imagemArquivo) : null), [imagemArquivo]);
  useEffect(() => {
    return () => {
      if (preview) URL.revokeObjectURL(preview);
    };
  }, [preview]);

  const tamanhosValidos = tamanhos
    .map((t) => ({ nome: t.nome.trim(), preco: Number(t.preco) }))
    .filter((t) => t.nome && t.preco > 0);

  function atualizarTamanho(indice: number, campo: keyof TamanhoRascunho, valor: string) {
    setTamanhos((atual) => atual.map((t, i) => (i === indice ? { ...t, [campo]: valor } : t)));
  }

  function removerLinhaTamanho(indice: number) {
    setTamanhos((atual) => atual.filter((_, i) => i !== indice));
  }

  function iniciarEdicao(p: Produto) {
    setEditandoId(p.id);
    setEditNome(p.nome);
    setEditPreco(String(p.preco));
  }

  function salvarEdicao(p: Produto) {
    const nomeLimpo = editNome.trim();
    const precoNum = Number(editPreco);
    const semTamanhos = p.tamanhos.length === 0;
    if (!nomeLimpo || (semTamanhos && !(precoNum > 0))) return;
    onEditar?.(p.id, semTamanhos ? { nome: nomeLimpo, preco: precoNum } : { nome: nomeLimpo });
    setEditandoId(null);
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!nome.trim()) return;
    if (temTamanhos) {
      if (tamanhosValidos.length === 0) return;
    } else if (!Number(preco)) {
      return;
    }

    onAdicionar({
      nome: nome.trim(),
      categoria,
      preco: Number(preco) || 0,
      descricao,
      imagemArquivo,
      tamanhos: temTamanhos ? tamanhosValidos : [],
    });
    setNome("");
    setPreco("");
    setDescricao("");
    setImagemArquivo(null);
    setTemTamanhos(false);
    setTamanhos([{ nome: "P", preco: "" }, { nome: "G", preco: "" }]);
    if (inputArquivoRef.current) inputArquivoRef.current.value = "";
  }

  return (
    <AppShell lojaSlug={lojaSlug} nomeLoja={nomeLoja}>
      <div className="space-y-6">
        <PageHeader title="Cardápio" description="Gerencie os produtos do seu food truck." />

        <Panel>
          <PanelHeader title="Adicionar produto" description="Aparece no cardápio assim que for cadastrado" />
          <form onSubmit={handleSubmit} className="grid gap-4 p-5 sm:grid-cols-2">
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
              <select id="categoria" value={categoria} onChange={(e) => setCategoria(e.target.value)} className={fieldClass}>
                {categorias.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-2 flex items-center justify-between rounded-md bg-admin-muted px-3 py-2.5">
              <div>
                <span className="block text-sm font-semibold text-admin-foreground">Tem tamanhos diferentes?</span>
                <span className="block text-xs text-admin-muted-foreground">Ex: P, M e G, cada um com seu preço</span>
              </div>
              <Switch aria-label="Produto com tamanhos" checked={temTamanhos} onCheckedChange={() => setTemTamanhos((v) => !v)} />
            </div>

            {temTamanhos ? (
              <div className="sm:col-span-2 flex flex-col gap-2.5">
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

            <div className="sm:col-span-2">
              <Button type="submit" disabled={enviando} className="w-full sm:w-auto">
                <Plus /> {enviando ? "Cadastrando..." : "Cadastrar produto"}
              </Button>
            </div>
          </form>
        </Panel>

        <Panel>
          <PanelHeader title="Produtos cadastrados" description={`${produtos.length} produto${produtos.length === 1 ? "" : "s"}`} />
          {produtos.length === 0 ? (
            <EmptyState title="Nenhum produto cadastrado" description="Use o formulário acima pra adicionar o primeiro." />
          ) : (
            <div className="divide-y divide-admin-border">
              {produtos.map((p) => (
                <div key={p.id} className="flex items-center gap-3 px-5 py-3.5">
                  <div className={cn("size-11 flex-none overflow-hidden rounded-md bg-admin-muted", !p.imagem_url && "bg-gradient-to-br from-admin-primary/40 to-admin-primary")}>
                    {p.imagem_url && (
                      // eslint-disable-next-line @next/next/no-img-element -- lista admin, sem necessidade dos recursos do next/image
                      <img src={p.imagem_url} alt={p.nome} className="h-full w-full object-cover" />
                    )}
                  </div>
                  {editandoId === p.id ? (
                    <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
                      <Input
                        aria-label="Nome do produto"
                        value={editNome}
                        onChange={(e) => setEditNome(e.target.value)}
                        onKeyDown={(e) => e.key === "Enter" && salvarEdicao(p)}
                        className="min-w-32 flex-1"
                      />
                      {p.tamanhos.length === 0 && (
                        <Input
                          aria-label="Preço (R$)"
                          type="number"
                          step="0.01"
                          value={editPreco}
                          onChange={(e) => setEditPreco(e.target.value)}
                          onKeyDown={(e) => e.key === "Enter" && salvarEdicao(p)}
                          className="w-24"
                        />
                      )}
                      <Button type="button" size="icon" aria-label="Salvar" onClick={() => salvarEdicao(p)}>
                        <Check className="size-4" />
                      </Button>
                      <Button type="button" variant="ghost" size="icon" aria-label="Cancelar" onClick={() => setEditandoId(null)}>
                        <X className="size-4" />
                      </Button>
                    </div>
                  ) : (
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-admin-foreground">{p.nome}</p>
                      <p className="mt-0.5 truncate text-xs text-admin-muted-foreground">
                        {p.categoria} · {p.tamanhos.length > 0 ? p.tamanhos.map((t) => `${t.nome} ${formatMoney(t.preco)}`).join(" · ") : formatMoney(p.preco)}
                      </p>
                    </div>
                  )}
                  {onEditar && editandoId !== p.id && (
                    <Button variant="ghost" size="icon" aria-label="Editar" onClick={() => iniciarEdicao(p)}>
                      <Pencil className="size-4" />
                    </Button>
                  )}
                  <Switch aria-label="Disponível hoje" checked={p.disponivel_hoje} onCheckedChange={() => onToggleDisponivel(p.id)} />
                  <Button variant="ghost" size="icon" aria-label="Remover" className="text-admin-destructive" onClick={() => onRemover(p.id)}>
                    <Trash2 className="size-4" />
                  </Button>
                </div>
              ))}
            </div>
          )}
        </Panel>
      </div>
    </AppShell>
  );
}
