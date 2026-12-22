"use client";

import { useMemo, useState } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { LojaShell } from "@/components/ui/LojaShell";
import { TopBackButton } from "@/components/ui/TopBackButton";
import { BottomActionBar } from "@/components/ui/BottomActionBar";
import { useCarrinho, type OpcaoEscolhida } from "@/lib/cart/cart-context";
import { useLoja } from "@/lib/loja/loja-context";
import { formatMoney } from "@/lib/format";
import { cn } from "@/lib/cn";
import type { Produto, ProdutoGrupo } from "@/lib/types";

// grupoId -> (opcaoId -> quantidade escolhida)
type Escolhas = Record<string, Record<string, number>>;

const totalDoGrupo = (escolhas: Escolhas, grupo: ProdutoGrupo) =>
  Object.values(escolhas[grupo.id] ?? {}).reduce((s, q) => s + q, 0);

function rotuloDoGrupo(g: ProdutoGrupo): string {
  if (g.maximo === 1) return g.minimo >= 1 ? "Escolha 1 · obrigatório" : "Escolha até 1";
  if (g.minimo >= 1) return g.minimo === g.maximo ? `Escolha ${g.maximo} · obrigatório` : `Escolha de ${g.minimo} a ${g.maximo} · obrigatório`;
  return `Escolha até ${g.maximo}`;
}

export function ProdutoClient({ produto }: { produto: Produto }) {
  const router = useRouter();
  const { href } = useLoja();
  const { adicionarItem } = useCarrinho();
  const [quantidade, setQuantidade] = useState(1);
  const [observacoes, setObservacoes] = useState("");
  const [tamanhoId, setTamanhoId] = useState(produto.tamanhos[0]?.id ?? null);
  const [escolhas, setEscolhas] = useState<Escolhas>({});

  const grupos = useMemo(() => (produto.grupos ?? []).filter((g) => g.opcoes.length > 0), [produto.grupos]);
  const tamanhoSelecionado = produto.tamanhos.find((t) => t.id === tamanhoId) ?? null;

  const opcoesEscolhidas = useMemo<OpcaoEscolhida[]>(
    () =>
      grupos.flatMap((g) =>
        g.opcoes
          .filter((o) => (escolhas[g.id]?.[o.id] ?? 0) > 0)
          .map((o) => ({ id: o.id, nome: o.nome, preco: o.preco, quantidade: escolhas[g.id][o.id] })),
      ),
    [grupos, escolhas],
  );
  const extras = opcoesEscolhidas.reduce((s, o) => s + o.preco * o.quantidade, 0);
  const precoUnitario = (tamanhoSelecionado?.preco ?? produto.preco) + extras;
  const gruposPendentes = grupos.filter((g) => {
    const total = totalDoGrupo(escolhas, g);
    return total < g.minimo || total > g.maximo;
  });
  const podeContinuar = produto.disponivel_hoje && gruposPendentes.length === 0;

  // grupo de escolha única: trocar por outra opção; tocar de novo desmarca (se opcional).
  function escolherUnica(g: ProdutoGrupo, opcaoId: string) {
    setEscolhas((atual) => {
      const marcada = (atual[g.id]?.[opcaoId] ?? 0) > 0;
      if (marcada) return g.minimo === 0 ? { ...atual, [g.id]: {} } : atual;
      return { ...atual, [g.id]: { [opcaoId]: 1 } };
    });
  }

  // grupo com várias escolhas: soma/subtrai respeitando o máximo do grupo.
  function ajustar(g: ProdutoGrupo, opcaoId: string, delta: 1 | -1) {
    setEscolhas((atual) => {
      const doGrupo = { ...(atual[g.id] ?? {}) };
      const total = Object.values(doGrupo).reduce((s, q) => s + q, 0);
      const novo = (doGrupo[opcaoId] ?? 0) + delta;
      if (novo < 0 || (delta === 1 && total >= g.maximo)) return atual;
      if (novo === 0) delete doGrupo[opcaoId];
      else doGrupo[opcaoId] = novo;
      return { ...atual, [g.id]: doGrupo };
    });
  }

  function continuar() {
    if (!podeContinuar) return;
    adicionarItem(
      produto,
      tamanhoSelecionado ? { id: tamanhoSelecionado.id, nome: tamanhoSelecionado.nome, preco: tamanhoSelecionado.preco } : null,
      quantidade,
      observacoes,
      opcoesEscolhidas,
    );
    router.push(href("/pagamento"));
  }

  const secao = "font-display text-[1.45rem] leading-tight font-bold";

  return (
    <LojaShell>
      <div className="relative mx-auto max-w-[640px] pb-32 lg:grid lg:max-w-[1100px] lg:grid-cols-2 lg:items-start lg:gap-6 lg:px-6 lg:pt-6">
        <div className="absolute top-4 left-4 z-10 lg:top-10 lg:left-10">
          <TopBackButton href={href("/cardapio")} />
        </div>

        <div className="relative aspect-[4/3] w-full bg-bege lg:sticky lg:top-24 lg:aspect-square lg:overflow-hidden lg:rounded-2xl">
          {produto.imagem_url && (
            <Image src={produto.imagem_url} alt={produto.nome} fill sizes="(min-width: 1024px) 520px, (min-width: 640px) 640px, 100vw" className="object-cover" priority />
          )}
          {produto.categoria && (
            <span className="absolute bottom-4 left-4 rounded-full bg-dark/90 px-3 py-1.5 text-[0.72rem] font-bold text-white backdrop-blur">
              {produto.categoria}
            </span>
          )}
        </div>

        <div className="px-5 pt-6 pb-2">
          <h1 className="font-display text-[2.1rem] leading-[1.08] font-bold">{produto.nome}</h1>
          {produto.descricao && (
            <p className="mt-3 text-[1rem] leading-7 text-ink-soft">{produto.descricao}</p>
          )}
          <p className="mt-4 text-[1.2rem] font-extrabold">
            {produto.tamanhos.length > 0 && (
              <span className="mr-1.5 text-[0.85rem] font-bold text-ink-soft">a partir de</span>
            )}
            {produto.desconto_percentual && (
              <span className="mr-1.5 text-[0.9rem] font-bold text-ink-soft line-through">
                {formatMoney(
                  produto.tamanhos.length > 0
                    ? Math.min(...produto.tamanhos.map((t) => t.preco_original ?? t.preco))
                    : (produto.preco_original ?? produto.preco),
                )}
              </span>
            )}
            {formatMoney(
              produto.tamanhos.length > 0 ? Math.min(...produto.tamanhos.map((t) => t.preco)) : produto.preco,
            )}
            {produto.desconto_percentual && (
              <span className="ml-2 rounded-full bg-orange px-2 py-0.5 text-[0.7rem] font-extrabold text-white">
                -{Math.round(produto.desconto_percentual)}%
              </span>
            )}
          </p>

          {!produto.disponivel_hoje && (
            <p className="mt-4 rounded-xl bg-red-tint px-3 py-2 text-center text-[0.82rem] font-bold text-red">
              Esse item não está disponível hoje.
            </p>
          )}

          {produto.tamanhos.length > 0 && (
            <>
              <div className="my-7 h-px bg-line" />
              <p className="mb-1 text-[0.7rem] font-extrabold tracking-wide text-orange uppercase">Escolha 1</p>
              <h2 className={secao}>Qual o tamanho?</h2>
              <div className="mt-4 space-y-3">
                {produto.tamanhos.map((t) => {
                  const ativo = tamanhoId === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setTamanhoId(t.id)}
                      aria-pressed={ativo}
                      className={cn(
                        "flex min-h-16 w-full items-center justify-between rounded-xl border bg-card px-4 py-3 text-left transition-colors",
                        ativo ? "border-orange bg-[#FFF6EC] ring-1 ring-orange" : "border-line",
                      )}
                    >
                      <span className="text-[0.95rem] font-extrabold">{t.nome}</span>
                      <span className="flex items-center gap-3">
                        <span className="text-[0.85rem] font-bold">{formatMoney(t.preco)}</span>
                        <span
                          className={cn(
                            "flex h-5 w-5 items-center justify-center rounded-full border text-[0.65rem] text-white",
                            ativo ? "border-orange bg-orange" : "border-line",
                          )}
                        >
                          {ativo && "✓"}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </>
          )}

          {grupos.map((g) => {
            const total = totalDoGrupo(escolhas, g);
            const pendente = total < g.minimo;
            return (
              <div key={g.id}>
                <div className="my-7 h-px bg-line" />
                <p className={cn("mb-1 text-[0.7rem] font-extrabold tracking-wide uppercase", pendente ? "text-red" : "text-orange")}>
                  {rotuloDoGrupo(g)}
                </p>
                <h2 className={secao}>{g.nome}</h2>
                <div className="mt-4 space-y-3">
                  {g.opcoes.map((o) => {
                    const qtd = escolhas[g.id]?.[o.id] ?? 0;
                    const ativo = qtd > 0;

                    if (g.maximo === 1) {
                      return (
                        <button
                          key={o.id}
                          type="button"
                          disabled={!o.disponivel}
                          onClick={() => escolherUnica(g, o.id)}
                          aria-pressed={ativo}
                          className={cn(
                            "flex min-h-16 w-full items-center justify-between rounded-xl border bg-card px-4 py-3 text-left transition-colors disabled:opacity-50",
                            ativo ? "border-orange bg-[#FFF6EC] ring-1 ring-orange" : "border-line",
                          )}
                        >
                          <span className="text-[0.95rem] font-extrabold">
                            {o.nome}
                            {!o.disponivel && <span className="ml-2 text-[0.72rem] font-bold text-red">indisponível</span>}
                          </span>
                          <span className="flex items-center gap-3">
                            {o.preco > 0 && <span className="text-[0.85rem] font-bold">+ {formatMoney(o.preco)}</span>}
                            <span
                              className={cn(
                                "flex h-5 w-5 items-center justify-center rounded-full border text-[0.65rem] text-white",
                                ativo ? "border-orange bg-orange" : "border-line",
                              )}
                            >
                              {ativo && "✓"}
                            </span>
                          </span>
                        </button>
                      );
                    }

                    return (
                      <div
                        key={o.id}
                        className={cn(
                          "flex min-h-16 w-full items-center justify-between gap-3 rounded-xl border bg-card px-4 py-3",
                          ativo ? "border-orange bg-[#FFF6EC] ring-1 ring-orange" : "border-line",
                          !o.disponivel && "opacity-50",
                        )}
                      >
                        <span className="min-w-0 text-[0.95rem] font-extrabold">
                          {o.nome}
                          {!o.disponivel && <span className="ml-2 text-[0.72rem] font-bold text-red">indisponível</span>}
                          {o.preco > 0 && <span className="block text-[0.82rem] font-bold text-ink-soft">+ {formatMoney(o.preco)}</span>}
                        </span>
                        <span className="flex flex-none items-center gap-1">
                          {ativo && (
                            <>
                              <button
                                type="button"
                                aria-label={`Diminuir ${o.nome}`}
                                onClick={() => ajustar(g, o.id, -1)}
                                className="flex h-9 w-9 items-center justify-center rounded-full border border-line bg-card text-lg font-extrabold active:bg-line"
                              >
                                −
                              </button>
                              <span className="w-6 text-center text-[0.95rem] font-extrabold tabular-nums">{qtd}</span>
                            </>
                          )}
                          <button
                            type="button"
                            aria-label={`Adicionar ${o.nome}`}
                            disabled={!o.disponivel || total >= g.maximo}
                            onClick={() => ajustar(g, o.id, 1)}
                            className="flex h-9 w-9 items-center justify-center rounded-full bg-orange text-lg font-extrabold text-white disabled:opacity-40"
                          >
                            +
                          </button>
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}

          <div className="my-7 h-px bg-line" />
          <div className="flex items-center justify-between">
            <h2 className={secao}>Quantidade</h2>
            <div className="flex h-12 items-center gap-1 rounded-full border border-line bg-card p-1">
              <button
                type="button"
                aria-label="Diminuir"
                onClick={() => setQuantidade((q) => Math.max(1, q - 1))}
                className="flex h-10 w-10 items-center justify-center rounded-full text-xl font-extrabold text-dark active:bg-line"
              >
                −
              </button>
              <span className="w-7 text-center text-[0.95rem] font-extrabold tabular-nums">{quantidade}</span>
              <button
                type="button"
                aria-label="Aumentar"
                onClick={() => setQuantidade((q) => q + 1)}
                className="flex h-10 w-10 items-center justify-center rounded-full text-xl font-extrabold text-dark active:bg-line"
              >
                +
              </button>
            </div>
          </div>

          <div className="mt-7">
            <label htmlFor="obs" className={cn(secao, "block")}>
              Alguma observação?
            </label>
            <p className="mt-1 text-[0.85rem] text-ink-soft">Ex.: sem cebola, molho à parte.</p>
            <textarea
              id="obs"
              placeholder="Escreva aqui (opcional)"
              value={observacoes}
              onChange={(e) => setObservacoes(e.target.value)}
              className="mt-3 min-h-24 w-full resize-y rounded-xl border border-line bg-card p-4 font-body text-[0.92rem] text-dark placeholder:text-ink-soft focus:border-orange focus:outline-none"
            />
          </div>
        </div>
      </div>

      <BottomActionBar>
        <button
          type="button"
          onClick={continuar}
          disabled={!podeContinuar}
          className="flex h-14 flex-1 items-center justify-between rounded-xl bg-orange px-5 text-[1rem] font-extrabold text-white disabled:opacity-50"
        >
          <span>{gruposPendentes.length > 0 ? `Falta escolher: ${gruposPendentes[0].nome}` : "Continuar"}</span>
          <span>{formatMoney(precoUnitario * quantidade)}</span>
        </button>
      </BottomActionBar>
    </LojaShell>
  );
}
