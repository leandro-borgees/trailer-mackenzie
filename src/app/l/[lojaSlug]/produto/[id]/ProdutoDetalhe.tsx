"use client";

import { useMemo, useRef, useState } from "react";
import Image from "next/image";
import { voarParaCarrinho } from "@/components/app/voarParaCarrinho";
import { chaveDoItem, useCarrinho, type ItemCarrinho, type OpcaoEscolhida } from "@/lib/cart/cart-context";
import { useToast } from "@/components/ui/toast/toast-context";
import { Quantidade } from "@/components/cliente/Quantidade";
import { campoTexto } from "@/components/cliente/botoes";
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

const linhaOpcao = "flex min-h-14 w-full items-center justify-between gap-3 py-2.5 text-left";
const listaOpcoes = "mt-2 divide-y divide-line";
const pilulas = "mt-3 flex flex-wrap gap-2";
const pilula = (ativo: boolean) =>
  cn(
    "flex min-h-11 items-center gap-2 rounded-full border px-4 py-1.5 text-left text-[0.92rem] font-bold disabled:opacity-50",
    ativo ? "border-botao bg-destaque-suave text-navy" : "border-campo bg-card text-dark",
  );

/** Escolhas do produto e o botão de adicionar. Usado na página do produto
 * (celular e links diretos) e na janela do cardápio (computador). */
export function ProdutoDetalhe({
  produto,
  aberta,
  emJanela = false,
  editar,
  onAdicionado,
}: {
  produto: Produto;
  aberta: boolean;
  emJanela?: boolean;
  /** linha do carrinho sendo editada: o botão grava em vez de somar */
  editar?: ItemCarrinho;
  onAdicionado: () => void;
}) {
  const { adicionarItem, trocarItem } = useCarrinho();
  const { mostrarToast } = useToast();
  const [destacado, setDestacado] = useState<string | null>(null);
  const [quantidade, setQuantidade] = useState(editar?.quantidade ?? 1);
  const [observacoes, setObservacoes] = useState(editar?.observacoes ?? "");
  const [tamanhoId, setTamanhoId] = useState(
    produto.tamanhos.find((t) => t.id === editar?.tamanho?.id)?.id ?? produto.tamanhos[0]?.id ?? null,
  );
  const [escolhas, setEscolhas] = useState<Escolhas>(() => {
    const inicial: Escolhas = {};
    for (const o of editar?.opcoes ?? []) {
      const grupo = (produto.grupos ?? []).find((g) => g.opcoes.some((x) => x.id === o.id && x.disponivel));
      if (grupo) (inicial[grupo.id] ??= {})[o.id] = o.quantidade;
    }
    return inicial;
  });
  const adicionadoEm = useRef(-Infinity);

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
      const limite = g.opcoes.find((o) => o.id === opcaoId)?.limite_repeticao;
      if (novo < 0 || (delta === 1 && (total >= g.maximo || (limite != null && novo > limite)))) return atual;
      if (novo === 0) delete doGrupo[opcaoId];
      else doGrupo[opcaoId] = novo;
      return { ...atual, [g.id]: doGrupo };
    });
  }

  function adicionar(e: { timeStamp: number; currentTarget: EventTarget }) {
    if (!podeAdicionar) return;
    const pendente = gruposPendentes[0];
    if (pendente) {
      setDestacado(pendente.id);
      const calmo = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      document.getElementById(`grupo-${pendente.id}`)?.scrollIntoView({ behavior: calmo ? "auto" : "smooth", block: "center" });
      return;
    }
    // duplo toque não soma duas vezes
    if (e.timeStamp - adicionadoEm.current < 800) return;
    adicionadoEm.current = e.timeStamp;
    const tamanho = tamanhoSelecionado ? { id: tamanhoSelecionado.id, nome: tamanhoSelecionado.nome, preco: tamanhoSelecionado.preco } : null;
    if (editar) trocarItem(chaveDoItem(editar), { produto, tamanho, quantidade, observacoes, opcoes: opcoesEscolhidas });
    else {
      adicionarItem(produto, tamanho, quantidade, observacoes, opcoesEscolhidas);
      voarParaCarrinho(e.currentTarget as Element);
    }
    mostrarToast(editar ? "Item atualizado" : "Adicionado ao carrinho");
    onAdicionado();
  }

  const temTamanhos = produto.tamanhos.length > 0;
  const precoBase = temTamanhos ? Math.min(...produto.tamanhos.map((t) => t.preco)) : produto.preco;
  const precoCheio = temTamanhos ? Math.min(...produto.tamanhos.map((t) => t.preco_original ?? t.preco)) : (produto.preco_original ?? produto.preco);
  const secao = "font-display text-[1rem] leading-tight";
  const painel = "rounded-mv border border-line bg-card p-4 shadow-(--mv-sombra) lg:p-5";

  const barra = (
    <div
      className={cn(
        "flex items-center gap-2.5 border border-line bg-card p-2 shadow-lg",
        emJanela
          ? "mx-3 mb-3 flex-none rounded-full"
          : "fixed inset-x-3 bottom-[calc(12px+env(safe-area-inset-bottom))] z-20 rounded-full lg:static lg:mt-4",
      )}
    >
      <Quantidade valor={quantidade} nome={produto.nome} onMenos={() => setQuantidade((q) => Math.max(1, q - 1))} onMais={() => setQuantidade((q) => q + 1)} className="rounded-full text-dark" />
      <span className="min-w-0 flex-1 text-center text-[1rem] font-extrabold tabular-nums">{formatMoney(precoUnitario * quantidade)}</span>
      <button
        type="button"
        onClick={adicionar}
        disabled={!podeAdicionar}
        className="flex min-h-12 flex-none items-center justify-center rounded-full bg-mostarda px-5 text-[0.95rem] font-extrabold text-navy active:scale-[0.99] disabled:cursor-not-allowed disabled:bg-bege disabled:text-ink-soft"
      >
        {!produto.disponivel_hoje ? "Indisponível" : !aberta ? "Loja fechada" : editar ? "Salvar" : "Adicionar"}
      </button>
    </div>
  );

  const preco = (
    <p className="mt-3 flex flex-wrap items-center gap-x-2 text-[1.15rem] font-extrabold text-navy">
      {temTamanhos && <span className="text-[0.85rem] font-medium text-ink-soft">a partir de</span>}
      {produto.desconto_percentual && <span className="text-[0.9rem] font-medium text-ink-soft line-through">{formatMoney(precoCheio)}</span>}
      {formatMoney(precoBase)}
      {produto.desconto_percentual && (
        <span className="rounded-md bg-mostarda px-2 py-0.5 text-[0.8rem] font-extrabold text-navy">Oferta -{Math.round(produto.desconto_percentual)}%</span>
      )}
    </p>
  );
  const descricao = produto.descricao && <p className="mt-3 text-[0.95rem] leading-relaxed text-ink-soft">{produto.descricao}</p>;

  // na página, cada parte da escolha é um cartão; na janela, uma seção corrida
  const bloco = emJanela ? "mt-5" : cn(painel, "mt-3 first:mt-0");

  const corpo = (
    <div className={emJanela ? "px-4 pt-5 pb-6 lg:px-6" : undefined}>
      {emJanela ? (
        <>
          <h1 className="pr-12 font-display text-[1.6rem] leading-[1.15]">{produto.nome}</h1>
          {descricao}
          {preco}
        </>
      ) : null}
      {!produto.disponivel_hoje && (
        <p className="mt-4 rounded-mv bg-sit-erro-suave px-3 py-2 text-[0.85rem] font-bold text-sit-erro">Esse item não está disponível hoje.</p>
      )}
      {!aberta && (
        <p className="mt-4 rounded-mv bg-sit-erro-suave px-3 py-2 text-[0.85rem] font-bold text-sit-erro">A loja está fechada agora.</p>
      )}

      {temTamanhos && (
        <section className={bloco}>
          <h2 className={secao}>Tamanho</h2>
          <div className={pilulas}>
            {produto.tamanhos.map((t) => {
              const ativo = tamanhoId === t.id;
              return (
                <button key={t.id} type="button" onClick={() => setTamanhoId(t.id)} aria-pressed={ativo} className={pilula(ativo)}>
                  {t.nome}
                  <span className="tabular-nums">{formatMoney(t.preco)}</span>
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
            className={cn(bloco, "scroll-mt-24", emJanela && alerta && "px-3 py-3", alerta && "rounded-mv ring-2 ring-red")}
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
                  "flex-none rounded-md px-2 py-1 text-xs font-extrabold",
                  g.minimo === 0 ? "bg-bege text-ink-soft" : pendente ? (alerta ? "bg-sit-erro text-white" : "bg-destaque-suave text-navy") : "bg-sit-pronto-suave text-sit-pronto",
                )}
              >
                {g.minimo === 0 ? "Opcional" : pendente ? "Obrigatório" : "✓ Escolhido"}
              </span>
            </div>
            <div className={g.maximo === 1 ? pilulas : listaOpcoes}>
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
                    <button key={o.id} type="button" disabled={!o.disponivel} onClick={() => escolherUnica(g, o.id)} aria-pressed={ativo} className={pilula(ativo)}>
                      {o.nome}
                      {o.preco > 0 && <span className="tabular-nums">+ {formatMoney(o.preco)}</span>}
                      {!o.disponivel && <span className="text-[0.75rem]">indisponível</span>}
                    </button>
                  );
                }

                const noLimite = o.limite_repeticao != null && qtd >= o.limite_repeticao;
                return (
                  <div key={o.id} className={cn(linhaOpcao, !o.disponivel && "opacity-50")}>
                    {nome}
                    {ativo ? (
                      <Quantidade
                        valor={qtd}
                        nome={o.nome}
                        onMenos={() => ajustar(g, o.id, -1)}
                        onMais={() => ajustar(g, o.id, 1)}
                        maisDesativado={!o.disponivel || total >= g.maximo || noLimite}
                      />
                    ) : (
                      <button
                        type="button"
                        aria-label={`Adicionar ${o.nome}`}
                        disabled={!o.disponivel || total >= g.maximo || noLimite}
                        onClick={() => ajustar(g, o.id, 1)}
                        className="flex h-11 w-11 flex-none items-center justify-center rounded-lg border border-line text-xl font-extrabold text-acao disabled:opacity-40"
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

      <div className={bloco}>
        <label htmlFor={`obs-${produto.id}`} className={cn(secao, "block")}>
          Observação
        </label>
        <textarea
          id={`obs-${produto.id}`}
          placeholder="Ex.: sem cebola, molho à parte (opcional)"
          value={observacoes}
          onChange={(e) => setObservacoes(e.target.value)}
          className={cn(campoTexto, "mt-2 h-auto min-h-20 resize-y rounded-lg py-3")}
        />
      </div>
    </div>
  );

  const foto = produto.imagem_url ? (
    <Image src={produto.imagem_url} alt={produto.nome} fill sizes="(min-width: 1024px) 480px, 100vw" className="object-cover" priority />
  ) : null;

  if (emJanela) {
    return (
      <div className={cn("flex max-h-[inherit] min-h-0", foto && "lg:h-[min(640px,85dvh)]")}>
        {foto && <div className="relative hidden w-[440px] flex-none bg-bege lg:block">{foto}</div>}
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          <div className="min-h-0 flex-1 overflow-y-auto">
            {foto && <div className="relative aspect-[4/3] max-h-[34dvh] w-full overflow-hidden bg-bege lg:hidden"><div className="mv-foto-folha absolute inset-0">{foto}</div></div>}
            {corpo}
          </div>
          {barra}
        </div>
      </div>
    );
  }

  return (
    <div className="grid gap-4 pb-28 lg:grid-cols-2 lg:items-start lg:pb-10">
      <section aria-label="Sobre o item">
        {foto && <div className="relative aspect-[4/3] w-full overflow-hidden rounded-mv bg-bege shadow-(--mv-sombra)">{foto}</div>}
        <div className={cn("flex flex-wrap items-center justify-between gap-x-3", foto && "mt-4")}>
          <h1 className="max-w-full font-display text-[1.6rem] leading-tight break-words lg:text-[1.75rem]">{produto.nome}</h1>
          <div className="[&>p]:mt-1">{preco}</div>
        </div>
        {descricao}
      </section>
      <section aria-label="Personalize seu pedido">
        {corpo}
        {barra}
      </section>
    </div>
  );
}
