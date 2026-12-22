"use client";

import { useMemo, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { LojaShell } from "@/components/ui/LojaShell";
import { BottomNav } from "@/components/ui/BottomNav";
import { CarrinhoFlutuante } from "@/components/ui/CarrinhoFlutuante";
import { IconSearch, IconUser } from "@/components/icons";
import { useCarrinho } from "@/lib/cart/cart-context";
import { useLoja } from "@/lib/loja/loja-context";
import { formatMoney } from "@/lib/format";
import { cn } from "@/lib/cn";
import type { Produto } from "@/lib/types";

const CONTEUDO = "mx-auto w-full max-w-[640px] lg:max-w-[1200px]";

const ORDEM_CATEGORIAS = ["Promoções", "Pratos", "Espetinhos", "Lanches", "Porções", "Bebidas", "Sobremesas"];

interface CardapioClientProps {
  produtos: Produto[];
  nome: string | null;
  aberta: boolean;
  tempoPreparo: number;
  enderecoResumo?: string | null;
  comEntrega?: boolean;
  recebePagamento?: boolean;
}

export function CardapioClient({ produtos, nome, aberta, tempoPreparo, enderecoResumo, comEntrega, recebePagamento = true }: CardapioClientProps) {
  const [categoria, setCategoria] = useState("Todos");
  const [busca, setBusca] = useState("");
  const { href, loja } = useLoja();

  const categorias = useMemo(() => {
    const presentes = new Set(produtos.map((p) => p.categoria).filter(Boolean) as string[]);
    const ordenadas = ORDEM_CATEGORIAS.filter((c) => presentes.has(c));
    const restantes = [...presentes].filter((c) => !ORDEM_CATEGORIAS.includes(c));
    return ["Todos", ...ordenadas, ...restantes];
  }, [produtos]);

  const lista = produtos.filter((p) => {
    const okCategoria = categoria === "Todos" || p.categoria === categoria;
    const okBusca = !busca || p.nome.toLowerCase().includes(busca.toLowerCase());
    return okCategoria && okBusca;
  });

  const primeiroNome = nome?.split(" ")[0];
  const iniciais = loja.nome
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((parte) => parte[0])
    .join("")
    .toUpperCase();

  return (
    <LojaShell>
      <div className="pb-40 lg:pb-32">
        <header className="relative overflow-hidden bg-dark px-5 pt-6 pb-7 text-white">
          <span aria-hidden className="absolute inset-x-0 top-0 h-1 bg-linear-to-r from-orange to-grad-bottom" />
          <div className={CONTEUDO}>
          <div className="flex items-center justify-between gap-3 lg:hidden">
            <div className="flex min-w-0 items-center gap-3">
              <span className="flex h-11 w-11 flex-none items-center justify-center rounded-xl bg-orange font-display text-[0.95rem] font-bold text-white">
                {iniciais}
              </span>
              <div className="min-w-0">
                <p className="text-[0.74rem] text-white/60">
                  {nome ? `Olá, ${primeiroNome} · pedindo em` : "Você está pedindo em"}
                </p>
                <p className="truncate font-display text-[1.15rem] leading-tight font-bold">{loja.nome}</p>
              </div>
            </div>
            <Link
              href={nome ? href("/perfil") : `/login?loja=${loja.slug}`}
              aria-label={nome ? "Perfil" : "Entrar"}
              className="flex h-11 w-11 flex-none items-center justify-center rounded-full text-white/90 active:bg-white/10"
            >
              <IconUser className="h-5 w-5" />
            </Link>
          </div>

          <h1 className="mt-7 max-w-[15rem] lg:mt-0 lg:max-w-none font-display text-[2rem] leading-[1.08] font-bold">
            O que vamos pedir hoje?
          </h1>

          <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-2 text-[0.85rem]">
            <span className={cn("flex items-center gap-2 font-bold", aberta ? "text-[#5fd08f]" : "text-white/60")}>
              <span className={cn("h-2 w-2 rounded-full", aberta ? "bg-[#5fd08f]" : "bg-white/50")} />
              {aberta ? "Aberto agora" : "Fechado"}
            </span>
            <span className="text-white/70">Pronto em ~{tempoPreparo} min</span>
            <span className="text-white/70">{comEntrega ? "Retirada ou entrega" : "Retirada no local"}</span>
          </div>
          {enderecoResumo && <p className="mt-2 text-[0.8rem] text-white/70">{enderecoResumo}</p>}
          </div>
        </header>

        {!recebePagamento && (
          <p role="status" className="border-b border-line bg-card px-5 py-3 text-[0.82rem] font-bold text-dark">
            Esta loja ainda não está recebendo pedidos pelo site. Você pode ver o cardápio à vontade.
          </p>
        )}

        <div className="sticky top-0 z-20 border-b border-line bg-bg/95 pt-3 pb-3 backdrop-blur-md lg:top-16">
          <div className={CONTEUDO}>
          <div className="relative mx-4 mb-3">
            <IconSearch className="pointer-events-none absolute top-1/2 left-4 h-[17px] w-[17px] -translate-y-1/2 text-ink-soft" />
            <input
              type="text"
              placeholder="Buscar no cardápio"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              className="h-12 w-full rounded-full border border-line bg-card pr-4 pl-11 font-body text-[0.95rem] text-dark placeholder:text-ink-soft focus:border-orange focus:outline-none"
            />
          </div>
          <div className="flex gap-2 overflow-x-auto px-4 [scrollbar-width:none]">
            {categorias.map((c) => (
              <button
                key={c}
                onClick={() => setCategoria(c)}
                className={cn(
                  "h-11 flex-none rounded-full px-5 text-[0.86rem] font-bold whitespace-nowrap transition-colors",
                  categoria === c ? "bg-orange text-white" : "border border-line bg-card text-dark",
                )}
              >
                {c}
              </button>
            ))}
          </div>
          </div>
        </div>

        <section className={cn(CONTEUDO, "px-4 pt-6 lg:px-6")}>
          <div className="mb-4 flex items-end justify-between">
            <div>
              <p className="text-[0.7rem] font-extrabold tracking-wide text-orange uppercase">Escolhas da casa</p>
              <h2 className="mt-0.5 font-display text-[1.7rem] leading-tight font-bold">
                {categoria === "Todos" ? "Cardápio" : categoria}
              </h2>
            </div>
            <span className="text-[0.75rem] text-ink-soft">
              {lista.length} {lista.length === 1 ? "item" : "itens"}
            </span>
          </div>

          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {lista.map((p, i) => (
              <ProdutoCard key={p.id} produto={p} prioridade={i === 0} />
            ))}
            {lista.length === 0 && <EstadoVazio busca={busca} onLimparBusca={() => setBusca("")} />}
          </div>
        </section>

        <footer className="px-5 pt-10 pb-2 text-center text-[0.75rem] text-ink-soft">
          Feito com <span className="font-extrabold text-dark">MesaViva</span>
        </footer>
      </div>
      <CarrinhoFlutuante />
      <BottomNav />
    </LojaShell>
  );
}

function ProdutoCard({ produto: p, prioridade }: { produto: Produto; prioridade: boolean }) {
  const { itens, adicionarItem, decrementarItem } = useCarrinho();
  const { href } = useLoja();
  // tamanho ou complemento obrigatório: precisa da página do produto pra escolher.
  const temTamanhos = p.tamanhos.length > 0;
  const precisaEscolher = temTamanhos || (p.grupos ?? []).some((g) => g.minimo > 0 && g.opcoes.length > 0);
  const quantidade = itens.find((i) => i.produto.id === p.id && !i.tamanho && i.observacoes === "" && i.opcoes.length === 0)?.quantidade ?? 0;
  const precoExibido = temTamanhos ? Math.min(...p.tamanhos.map((t) => t.preco)) : p.preco;
  const botao =
    "flex h-11 w-11 flex-none items-center justify-center rounded-full bg-orange text-[1.3rem] leading-none font-extrabold text-white active:bg-orange-deep";

  return (
    <article className="group overflow-hidden rounded-2xl border border-line bg-card shadow-[0_8px_24px_rgba(34,30,28,.07)]">
      <Link href={href(`/produto/${p.id}`)} className="block text-inherit no-underline">
        <div className="relative aspect-[16/10] w-full overflow-hidden bg-bege">
          {p.imagem_url && (
            <Image
              src={p.imagem_url}
              alt={p.nome}
              fill
              priority={prioridade}
              sizes="(min-width: 1024px) 390px, (min-width: 640px) 320px, 100vw"
              className="object-cover transition-transform duration-500 group-hover:scale-[1.025]"
            />
          )}
          {!p.disponivel_hoje && (
            <span className="absolute top-3 left-3 rounded-full bg-dark/85 px-2.5 py-1 text-[0.68rem] font-extrabold text-white">
              Indisponível hoje
            </span>
          )}
        </div>
      </Link>

      <div className="p-4">
        <div className="flex items-start gap-4">
          <Link href={href(`/produto/${p.id}`)} className="min-w-0 flex-1 text-inherit no-underline">
            <h3 className="font-display text-[1.25rem] leading-tight font-bold">{p.nome}</h3>
            {p.descricao && (
              <p className="mt-1.5 line-clamp-2 text-[0.85rem] leading-relaxed text-ink-soft">{p.descricao}</p>
            )}
          </Link>

          {!p.disponivel_hoje ? null : precisaEscolher ? (
            <Link href={href(`/produto/${p.id}`)} aria-label={`Escolher opções de ${p.nome}`} className={botao}>
              +
            </Link>
          ) : quantidade === 0 ? (
            <button type="button" aria-label={`Adicionar ${p.nome}`} onClick={() => adicionarItem(p, null, 1, "")} className={botao}>
              +
            </button>
          ) : (
            <div className="flex h-11 flex-none items-center gap-1 rounded-full border border-line bg-bg p-1">
              <button
                type="button"
                aria-label={`Diminuir ${p.nome}`}
                onClick={() => decrementarItem(p.id, null, "")}
                className="flex h-9 w-9 items-center justify-center rounded-full text-[1.1rem] leading-none font-extrabold text-dark active:bg-line"
              >
                −
              </button>
              <span className="min-w-4 text-center text-[0.9rem] font-extrabold tabular-nums">{quantidade}</span>
              <button
                type="button"
                aria-label={`Aumentar ${p.nome}`}
                onClick={() => adicionarItem(p, null, 1, "")}
                className="flex h-9 w-9 items-center justify-center rounded-full bg-orange text-[1.1rem] leading-none font-extrabold text-white active:bg-orange-deep"
              >
                +
              </button>
            </div>
          )}
        </div>

        <div className="mt-4 flex items-center justify-between">
          <p className="text-[1.05rem] font-extrabold">
            {temTamanhos && <span className="mr-1 text-[0.78rem] font-bold text-ink-soft">a partir de</span>}
            {p.desconto_percentual && (
              <span className="mr-1.5 text-[0.8rem] font-bold text-ink-soft line-through">
                {formatMoney(temTamanhos ? Math.min(...p.tamanhos.map((t) => t.preco_original ?? t.preco)) : (p.preco_original ?? p.preco))}
              </span>
            )}
            {formatMoney(precoExibido)}
            {p.desconto_percentual && (
              <span className="ml-2 rounded-full bg-orange px-2 py-0.5 text-[0.68rem] font-extrabold text-white">
                -{Math.round(p.desconto_percentual)}%
              </span>
            )}
          </p>
          {p.disponivel_hoje && (
            <Link
              href={href(`/produto/${p.id}`)}
              className="flex min-h-11 items-center text-[0.8rem] font-bold text-orange no-underline"
            >
              Personalizar ›
            </Link>
          )}
        </div>
      </div>
    </article>
  );
}

function EstadoVazio({ busca, onLimparBusca }: { busca: string; onLimparBusca: () => void }) {
  return (
    <div className="flex flex-col items-center gap-2.5 py-14 text-center sm:col-span-full">
      <span className="flex h-14 w-14 items-center justify-center rounded-full bg-bege text-2xl">🔎</span>
      <p className="font-display text-[1.4rem] font-bold text-dark">Nada por aqui</p>
      <p className="max-w-56 text-[0.85rem] text-ink-soft">
        {busca
          ? `Não achamos nada pra "${busca}". Tente outra palavra.`
          : "Não há produtos nessa categoria no momento."}
      </p>
      {busca && (
        <button
          type="button"
          onClick={onLimparBusca}
          className="mt-1 h-11 rounded-full bg-orange px-5 text-[0.85rem] font-bold text-white active:bg-orange-deep"
        >
          Limpar busca
        </button>
      )}
    </div>
  );
}
