"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { PhoneShell } from "@/components/ui/PhoneShell";
import { AdminNav } from "@/components/ui/AdminNav";
import { AdminLogoutButton } from "@/components/ui/AdminLogoutButton";
import { Toggle } from "@/components/ui/Toggle";
import { IconTrash } from "@/components/icons";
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

export function AdminCardapioView({
  nomeLoja,
  produtos,
  onAdicionar,
  onToggleDisponivel,
  onRemover,
  enviando = false,
}: {
  nomeLoja: string;
  produtos: Produto[];
  onAdicionar: (input: NovoProdutoInput) => void;
  onToggleDisponivel: (id: string) => void;
  onRemover: (id: string) => void;
  enviando?: boolean;
}) {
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
  const inputArquivoRef = useRef<HTMLInputElement>(null);

  const preview = useMemo(
    () => (imagemArquivo ? URL.createObjectURL(imagemArquivo) : null),
    [imagemArquivo],
  );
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

  const precoPreview = temTamanhos
    ? (tamanhosValidos.length > 0 ? Math.min(...tamanhosValidos.map((t) => t.preco)) : 0)
    : Number(preco) || 0;

  return (
    <PhoneShell>
      <div className="pb-24">
        <div className="flex items-start justify-between px-5 pt-5.5 pb-1.5">
          <div>
            <h1 className="font-display text-2xl font-bold">Cardápio</h1>
            <p className="mt-0.5 text-sm text-ink-soft">{nomeLoja}</p>
          </div>
          <AdminLogoutButton />
        </div>

        <form onSubmit={handleSubmit} className="cartao-suave mx-5 mt-4.5 rounded-2xl p-4.5">
          <h2 className="mb-3.5 font-display text-[1.05rem] font-bold">Adicionar produto</h2>

          <div className="mb-3.5">
            <label className="mb-1.5 block text-[0.78rem] font-bold text-ink-soft">Foto do produto</label>
            <button
              type="button"
              onClick={() => inputArquivoRef.current?.click()}
              className="relative h-24 w-24 overflow-hidden rounded-2xl border-2 border-dashed border-line/80 bg-bg transition-colors hover:border-orange/60"
            >
              {preview ? (
                // eslint-disable-next-line @next/next/no-img-element -- preview local (blob:), next/image não serve blob URL
                <img src={preview} alt="Prévia da foto" className="h-full w-full object-cover" />
              ) : (
                <span className="flex h-full items-center justify-center px-2 text-center text-[0.72rem] font-bold text-ink-soft">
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

          <div className="mb-3.5">
            <label htmlFor="nome" className="mb-1.5 block text-[0.78rem] font-bold text-ink-soft">
              Nome do produto
            </label>
            <input
              id="nome"
              value={nome}
              onChange={(e) => setNome(e.target.value)}
              placeholder="Ex: Burger Vegano"
              className="w-full rounded-[10px] border border-line/70 bg-bg px-3 py-2.5 font-body text-[0.92rem] text-dark focus:border-orange focus:bg-white focus:outline-none"
            />
          </div>

          <div className="mb-3.5">
            <label htmlFor="categoria" className="mb-1.5 block text-[0.78rem] font-bold text-ink-soft">
              Categoria
            </label>
            <select
              id="categoria"
              value={categoria}
              onChange={(e) => setCategoria(e.target.value)}
              className="w-full rounded-[10px] border border-line/70 bg-bg px-3 py-2.5 font-body text-[0.92rem] text-dark focus:border-orange focus:bg-white focus:outline-none"
            >
              {categorias.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </div>

          <div className="mb-1 flex items-center justify-between rounded-[10px] bg-bg px-3 py-2.5">
            <div>
              <span className="block text-[0.82rem] font-bold text-dark">Tem tamanhos diferentes?</span>
              <span className="block text-[0.72rem] text-ink-soft">Ex: P, M e G, cada um com seu preço</span>
            </div>
            <Toggle size="sm" on={temTamanhos} onToggle={() => setTemTamanhos((v) => !v)} label="Produto com tamanhos" />
          </div>

          {temTamanhos ? (
            <div className="mt-3.5 flex flex-col gap-2.5">
              {tamanhos.map((t, i) => (
                <div key={i} className="flex items-center gap-2">
                  <input
                    value={t.nome}
                    onChange={(e) => atualizarTamanho(i, "nome", e.target.value)}
                    placeholder="Nome (P, M, G...)"
                    className="w-24 rounded-[10px] border border-line/70 bg-bg px-3 py-2.5 font-body text-[0.9rem] text-dark focus:border-orange focus:bg-white focus:outline-none"
                  />
                  <input
                    type="number"
                    step="0.01"
                    value={t.preco}
                    onChange={(e) => atualizarTamanho(i, "preco", e.target.value)}
                    placeholder="Preço (R$)"
                    className="flex-1 rounded-[10px] border border-line/70 bg-bg px-3 py-2.5 font-body text-[0.92rem] text-dark focus:border-orange focus:bg-white focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => removerLinhaTamanho(i)}
                    aria-label="Remover tamanho"
                    className="flex h-9 w-9 flex-none items-center justify-center rounded-[9px] bg-red-tint text-red"
                  >
                    <IconTrash className="h-4 w-4" />
                  </button>
                </div>
              ))}
              <button
                type="button"
                onClick={() => setTamanhos((atual) => [...atual, { nome: "", preco: "" }])}
                className="self-start text-[0.8rem] font-bold text-orange underline"
              >
                + Adicionar tamanho
              </button>
            </div>
          ) : (
            <div className="mt-3.5">
              <label htmlFor="preco" className="mb-1.5 block text-[0.78rem] font-bold text-ink-soft">
                Preço (R$)
              </label>
              <input
                id="preco"
                type="number"
                step="0.01"
                value={preco}
                onChange={(e) => setPreco(e.target.value)}
                placeholder="24.90"
                className="w-full rounded-[10px] border border-line/70 bg-bg px-3 py-2.5 font-body text-[0.92rem] text-dark focus:border-orange focus:bg-white focus:outline-none"
              />
            </div>
          )}

          <div className="mt-3.5 mb-1">
            <label htmlFor="descricao" className="mb-1.5 block text-[0.78rem] font-bold text-ink-soft">
              Descrição (opcional)
            </label>
            <textarea
              id="descricao"
              value={descricao}
              onChange={(e) => setDescricao(e.target.value)}
              placeholder="Ex: Pão brioche, queijo cheddar e molho da casa"
              rows={2}
              className="w-full resize-none rounded-[10px] border border-line/70 bg-bg px-3 py-2.5 font-body text-[0.92rem] text-dark placeholder:text-ink-soft focus:border-orange focus:bg-white focus:outline-none"
            />
          </div>

          {(nome.trim() || preview) && (
            <div className="mt-4">
              <span className="mb-2 block text-[0.78rem] font-bold text-ink-soft">
                Como vai aparecer no cardápio
              </span>
              <ProdutoPreviewCard
                nome={nome.trim() || "Nome do produto"}
                descricao={descricao.trim()}
                preco={precoPreview}
                aPartirDe={temTamanhos}
                imagemUrl={preview}
              />
            </div>
          )}

          <button
            type="submit"
            disabled={enviando}
            className="mt-4 w-full rounded-full bg-orange py-3.5 font-body text-[0.95rem] font-extrabold text-white shadow-[0_10px_22px_-6px_rgba(217,105,14,.5)] disabled:opacity-60 disabled:shadow-none"
          >
            {enviando ? "Cadastrando..." : "Cadastrar produto"}
          </button>
        </form>

        <h3 className="mx-5 mt-6.5 mb-3.5 font-display text-[1.1rem] font-bold">Produtos cadastrados</h3>
        {produtos.length === 0 && (
          <p className="mx-5 py-8 text-center text-[0.85rem] text-ink-soft">
            Nenhum produto cadastrado ainda. Use o formulário acima pra adicionar o primeiro.
          </p>
        )}
        <div className="mx-5 flex flex-col gap-2.5">
          {produtos.map((p) => (
            <div key={p.id} className="cartao-suave flex items-center gap-3 rounded-2xl px-3.5 py-3">
              <div
                className={cn(
                  "h-11 w-11 flex-none overflow-hidden rounded-[10px]",
                  !p.imagem_url && "bg-linear-to-br from-[#F2A24A] to-orange-deep",
                )}
              >
                {p.imagem_url && (
                  // eslint-disable-next-line @next/next/no-img-element -- lista admin, sem necessidade dos recursos do next/image
                  <img src={p.imagem_url} alt={p.nome} className="h-full w-full object-cover" />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <div className="truncate text-[0.92rem] font-extrabold">{p.nome}</div>
                <div className="mt-0.5 truncate text-[0.78rem] text-ink-soft">
                  {p.categoria} ·{" "}
                  {p.tamanhos.length > 0
                    ? p.tamanhos.map((t) => `${t.nome} ${formatMoney(t.preco)}`).join(" · ")
                    : formatMoney(p.preco)}
                </div>
              </div>
              <Toggle
                size="sm"
                on={p.disponivel_hoje}
                onToggle={() => onToggleDisponivel(p.id)}
                label="Disponível hoje"
              />
              <button
                onClick={() => onRemover(p.id)}
                aria-label="Remover"
                className="flex h-8 w-8 flex-none items-center justify-center rounded-[9px] bg-red-tint text-red"
              >
                <IconTrash className="h-4 w-4" />
              </button>
            </div>
          ))}
        </div>
      </div>
      <AdminNav />
    </PhoneShell>
  );
}

/** Espelha o card do cliente (CardapioClient.tsx) pra mostrar em tempo real
 * como o produto vai aparecer no cardápio enquanto o admin ainda está
 * preenchendo o formulário. */
function ProdutoPreviewCard({
  nome,
  descricao,
  preco,
  aPartirDe,
  imagemUrl,
}: {
  nome: string;
  descricao: string;
  preco: number;
  aPartirDe: boolean;
  imagemUrl: string | null;
}) {
  return (
    <div className="w-[168px] overflow-hidden rounded-2xl bg-card shadow-[0_2px_6px_rgba(34,30,28,.05),0_10px_24px_-8px_rgba(34,30,28,.16)]">
      <div className="relative h-24 w-full overflow-hidden bg-[#EFEAE3]">
        {imagemUrl && (
          // eslint-disable-next-line @next/next/no-img-element -- preview local (blob:), next/image não serve blob URL
          <img src={imagemUrl} alt={nome} className="h-full w-full object-cover" />
        )}
      </div>
      <div className="px-3 pt-2.5">
        <div className="truncate text-[0.92rem] leading-tight font-extrabold">{nome}</div>
        {descricao && <p className="mt-0.5 line-clamp-1 text-[0.74rem] text-ink-soft">{descricao}</p>}
      </div>
      <div className="flex items-center justify-between px-3 pt-1.5 pb-3">
        <span className="text-[0.8rem] font-bold text-dark">
          {aPartirDe ? "a partir de " : ""}
          {formatMoney(preco)}
        </span>
        <span className="flex h-7 w-7 items-center justify-center rounded-full bg-orange text-base leading-none font-extrabold text-white">
          +
        </span>
      </div>
    </div>
  );
}
