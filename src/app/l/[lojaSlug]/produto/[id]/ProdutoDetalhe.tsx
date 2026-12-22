"use client";

import { useMemo, useState } from "react";
import Image from "next/image";
import { useCarrinho, type OpcaoEscolhida } from "@/lib/cart/cart-context";
import { useToast } from "@/components/ui/toast/toast-context";
import { Quantidade } from "@/components/cliente/Quantidade";
import { botaoPrincipal, campoTexto } from "@/components/cliente/botoes";
import { formatMoney } from "@/lib/format";
import { cn } from "@/lib/cn";
import type { Produto, ProdutoGrupo } from "@/lib/types";

// grupoId -> (opcaoId -> quantidade escolhida)
type Escolhas = Record<string, Record<string, number>>;

const totalDoGrupo = (escolhas: Escolhas, grupo: ProdutoGrupo) =>
  Object.values(escolhas[grupo.id] ?? {}).reduce((s, q) => s + q, 0);

function regraDoGrupo(g: ProdutoGrupo): string {
  if (g.maximo === 1) return g.minimo >= 1 ? "Escolha 1" : "Escolha até 1";
  if (g.minimo >= 1) return g.minimo === g.maximo ? `Escolha ${g.maximo}` : `Escolha de ${g.minimo} a ${g.maximo}`;
  return `Escolha até ${g.maximo}`;
}

const marcador = (ativo: boolean) =>
  cn("flex h-6 w-6 flex-none items-center justify-center rounded-full border text-[0.7rem] text-white", ativo ? "border-acao bg-acao" : "border-campo");

const linhaOpcao = (ativo: boolean) =>
  cn(
    "flex min-h-14 w-full items-center justify-between gap-3 rounded-mv border bg-card px-4 py-2.5 text-left",
    ativo ? "border-acao ring-1 ring-acao" : "border-line",
  );

/** Escolhas do produto e o botão de adicionar. Usado na página do produto
 * (celular e links diretos) e na janela do cardápio (computador). */
export function ProdutoDetalhe({
  produto,
  aberta,
  emJanela = false,
  onAdicionado,
}: {
  produto: Produto;
  aberta: boolean;
  emJanela?: boolean;
  onAdicionado: () => void;
}) {
  const { adicionarItem } = useCarrinho();
  const { mostrarToast } = useToast();
  const [destacado, setDestacado] = useState<string | null>(null);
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
  const podeAdicionar = produto.disponivel_hoje && aberta;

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

  function adicionar() {
    if (!podeAdicionar) return;
    const pendente = gruposPendentes[0];
    if (pendente) {
      setDestacado(pendente.id);
      const calmo = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      document.getElementById(`grupo-${pendente.id}`)?.scrollIntoView({ behavior: calmo ? "auto" : "smooth", block: "center" });
      return;
    }
    adicionarItem(
      produto,
      tamanhoSelecionado ? { id: tamanhoSelecionado.id, nome: tamanhoSelecionado.nome, preco: tamanhoSelecionado.preco } : null,
      quantidade,
      observacoes,
      opcoesEscolhidas,
    );
    mostrarToast("Adicionado ao carrinho");
    onAdicionado();
  }

  const temTamanhos = produto.tamanhos.length > 0;
  const precoBase = temTamanhos ? Math.min(...produto.tamanhos.map((t) => t.preco)) : produto.preco;
  const precoCheio = temTamanhos ? Math.min(...produto.tamanhos.map((t) => t.preco_original ?? t.preco)) : (produto.preco_original ?? produto.preco);
  const secao = "font-display text-[1.1rem] leading-tight";

  const barra = (
    <div
      className={cn(
        "flex items-center gap-3 border-t border-line bg-card px-4 pt-3 pb-[calc(12px+env(safe-area-inset-bottom))]",
        emJanela ? "flex-none" : "fixed inset-x-0 bottom-0 z-20 lg:static lg:mt-6 lg:rounded-mv lg:border",
      )}
    >
      <Quantidade valor={quantidade} nome={produto.nome} onMenos={() => setQuantidade((q) => Math.max(1, q - 1))} onMais={() => setQuantidade((q) => q + 1)} />
      <button type="button" onClick={adicionar} disabled={!podeAdicionar} className={cn(botaoPrincipal, "min-w-0 flex-1")}>
        {!produto.disponivel_hoje ? "Indisponível hoje" : !aberta ? "Loja fechada" : `Adicionar · ${formatMoney(precoUnitario * quantidade)}`}
      </button>
    </div>
  );

  const corpo = (
    <div className={cn("px-4 pt-5 pb-6 lg:px-6", !emJanela && "lg:px-0 lg:pt-0 lg:pb-0")}>
      <h1 className={cn("font-display text-[1.6rem] leading-[1.15]", emJanela && "pr-12")}>{produto.nome}</h1>
      {produto.descricao && <p className="mt-2 text-[0.95rem] leading-relaxed text-ink-soft">{produto.descricao}</p>}
      <p className="mt-3 flex flex-wrap items-center gap-x-2 text-[1.15rem] font-extrabold">
        {temTamanhos && <span className="text-[0.85rem] font-medium text-ink-soft">a partir de</span>}
        {produto.desconto_percentual && <span className="text-[0.9rem] font-medium text-ink-soft line-through">{formatMoney(precoCheio)}</span>}
        {formatMoney(precoBase)}
        {produto.desconto_percentual && (
          <span className="rounded-md bg-lilas px-2 py-0.5 text-[0.75rem] text-lilas-texto">-{Math.round(produto.desconto_percentual)}%</span>
        )}
      </p>

      {!produto.disponivel_hoje && (
        <p className="mt-4 rounded-mv bg-red-tint px-3 py-2 text-[0.85rem] font-bold text-red">Esse item não está disponível hoje.</p>
      )}
      {!aberta && (
        <p className="mt-4 rounded-mv bg-sit-erro-suave px-3 py-2 text-[0.85rem] font-bold text-sit-erro">A loja está fechada agora. Dá pra ver, mas não pra pedir.</p>
      )}

      {temTamanhos && (
        <section className="mt-6 border-t border-line pt-5">
          <h2 className={secao}>Tamanho</h2>
          <div className="mt-3 space-y-2">
            {produto.tamanhos.map((t) => {
              const ativo = tamanhoId === t.id;
              return (
                <button key={t.id} type="button" onClick={() => setTamanhoId(t.id)} aria-pressed={ativo} className={linhaOpcao(ativo)}>
                  <span className="text-[0.95rem] font-bold">{t.nome}</span>
                  <span className="flex items-center gap-3">
                    <span className="text-[0.9rem] font-extrabold">{formatMoney(t.preco)}</span>
                    <span className={marcador(ativo)}>{ativo && "✓"}</span>
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {grupos.map((g) => {
        const total = totalDoGrupo(escolhas, g);
        const pendente = total < g.minimo;
        const alerta = pendente && destacado === g.id;
        return (
          <section
            key={g.id}
            id={`grupo-${g.id}`}
            className={cn("mt-6 border-t border-line pt-5", alerta && "rounded-mv border-t-0 px-3 pb-3 ring-2 ring-red")}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className={secao}>{g.nome}</h2>
                <p className="mt-0.5 text-[0.82rem] text-ink-soft">
                  {regraDoGrupo(g)} ({total} de {g.maximo})
                </p>
              </div>
              <span
                className={cn(
                  "flex-none rounded-md px-2 py-1 text-[0.72rem] font-extrabold",
                  g.minimo === 0 ? "bg-bege text-ink-soft" : pendente ? (alerta ? "bg-red text-white" : "bg-grafite text-white") : "bg-green-tint text-green",
                )}
              >
                {g.minimo === 0 ? "Opcional" : pendente ? "Obrigatório" : "✓ Escolhido"}
              </span>
            </div>
            <div className="mt-3 space-y-2">
              {g.opcoes.map((o) => {
                const qtd = escolhas[g.id]?.[o.id] ?? 0;
                const ativo = qtd > 0;
                const nome = (
                  <span className="min-w-0 text-[0.95rem] font-bold">
                    {o.nome}
                    {!o.disponivel && <span className="ml-2 text-[0.75rem] text-red">indisponível</span>}
                    {o.preco > 0 && <span className="block text-[0.82rem] font-medium text-ink-soft">+ {formatMoney(o.preco)}</span>}
                  </span>
                );

                if (g.maximo === 1) {
                  return (
                    <button
                      key={o.id}
                      type="button"
                      disabled={!o.disponivel}
                      onClick={() => escolherUnica(g, o.id)}
                      aria-pressed={ativo}
                      className={cn(linhaOpcao(ativo), "disabled:opacity-50")}
                    >
                      {nome}
                      <span className={marcador(ativo)}>{ativo && "✓"}</span>
                    </button>
                  );
                }

                return (
                  <div key={o.id} className={cn(linhaOpcao(ativo), !o.disponivel && "opacity-50")}>
                    {nome}
                    {ativo ? (
                      <Quantidade
                        valor={qtd}
                        nome={o.nome}
                        onMenos={() => ajustar(g, o.id, -1)}
                        onMais={() => ajustar(g, o.id, 1)}
                        maisDesativado={!o.disponivel || total >= g.maximo}
                      />
                    ) : (
                      <button
                        type="button"
                        aria-label={`Adicionar ${o.nome}`}
                        disabled={!o.disponivel || total >= g.maximo}
                        onClick={() => ajustar(g, o.id, 1)}
                        className="flex h-11 w-11 flex-none items-center justify-center rounded-full border border-line text-xl font-extrabold text-acao disabled:opacity-40"
                      >
                        +
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        );
      })}

      <div className="mt-6 border-t border-line pt-5">
        <label htmlFor={`obs-${produto.id}`} className={cn(secao, "block")}>
          Observação
        </label>
        <textarea
          id={`obs-${produto.id}`}
          placeholder="Ex.: sem cebola, molho à parte (opcional)"
          value={observacoes}
          onChange={(e) => setObservacoes(e.target.value)}
          className={cn(campoTexto, "mt-3 h-auto min-h-24 resize-y py-3")}
        />
      </div>
    </div>
  );

  const foto = produto.imagem_url ? (
    <Image src={produto.imagem_url} alt={produto.nome} fill sizes="(min-width: 1024px) 480px, 100vw" className="object-cover" priority />
  ) : null;

  if (emJanela) {
    return (
      <div className={cn("flex max-h-[inherit] min-h-0", foto && "h-[min(640px,85dvh)]")}>
        {foto && <div className="relative w-[440px] flex-none bg-bege">{foto}</div>}
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          <div className="min-h-0 flex-1 overflow-y-auto">{corpo}</div>
          {barra}
        </div>
      </div>
    );
  }

  return (
    <div className={cn("pb-24 lg:pb-10", foto ? "lg:grid lg:grid-cols-2 lg:items-start lg:gap-8" : "lg:mx-auto lg:max-w-[560px]")}>
      {foto && <div className="relative h-[220px] w-full bg-bege lg:sticky lg:top-24 lg:aspect-square lg:h-auto lg:overflow-hidden lg:rounded-mv">{foto}</div>}
      <div>
        {corpo}
        {barra}
      </div>
    </div>
  );
}
