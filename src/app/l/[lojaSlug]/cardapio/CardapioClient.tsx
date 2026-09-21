"use client";

import { useMemo, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { PhoneShell } from "@/components/ui/PhoneShell";
import { BottomNav } from "@/components/ui/BottomNav";
import { CarrinhoFlutuante } from "@/components/ui/CarrinhoFlutuante";
import { IconSearch, IconUser } from "@/components/icons";
import { useCarrinho } from "@/lib/cart/cart-context";
import { useLoja } from "@/lib/loja/loja-context";
import { formatMoney } from "@/lib/format";
import { cn } from "@/lib/cn";
import type { Produto } from "@/lib/types";

const ORDEM_CATEGORIAS = ["Promoções", "Pratos", "Espetinhos", "Lanches", "Porções", "Bebidas", "Sobremesas"];

export function CardapioClient({ produtos, nome }: { produtos: Produto[]; nome: string | null }) {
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

  return (
    <PhoneShell>
      <div className="pb-24">
        <div className="flex items-center justify-between px-5 pt-5.5 pb-3.5">
          <div>
            <p className="text-[0.8rem] font-bold text-ink-soft">{nome ? `Olá, ${primeiroNome}` : "Olá"} 👋</p>
            <h1 className="mt-0.5 font-display text-[1.55rem] leading-tight font-bold">
              O que vamos pedir hoje?
            </h1>
          </div>
          <Link
            href={nome ? href("/perfil") : `/login?loja=${loja.slug}`}
            aria-label={nome ? "Perfil" : "Entrar"}
            className="flex h-[46px] w-[46px] flex-none items-center justify-center rounded-full bg-linear-to-br from-[#F2A24A] to-orange-deep text-white shadow-[0_8px_18px_-6px_rgba(217,105,14,.55)]"
          >
            <IconUser className="h-5 w-5" />
          </Link>
        </div>

        <div className="bg-hero relative mx-5 mb-4 flex items-center gap-3 overflow-hidden rounded-2xl px-4.5 py-3.5">
          <span className="text-2xl">🔥</span>
          <div>
            <p className="text-[0.9rem] font-extrabold text-white">Feito na hora, pra você</p>
            <p className="text-[0.76rem] text-white/75">Peça agora e retire fresquinho no trailer</p>
          </div>
        </div>

        <div className="relative mx-5 mb-4">
          <IconSearch className="pointer-events-none absolute top-1/2 left-3.5 h-[18px] w-[18px] -translate-y-1/2 text-ink-soft" />
          <input
            type="text"
            placeholder="Buscar no cardápio"
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            className="w-full rounded-2xl border border-transparent bg-[#F1E9DF] py-3.5 pr-4 pl-10.5 font-body text-[0.95rem] text-dark placeholder:text-ink-soft focus:border-orange focus:bg-white focus:outline-none"
          />
        </div>

        <div className="mb-5 flex gap-2.5 overflow-x-auto px-5 pb-1">
          {categorias.map((c) => (
            <button
              key={c}
              onClick={() => setCategoria(c)}
              className={cn(
                "flex-none rounded-full px-4.5 py-2.5 text-[0.86rem] font-bold whitespace-nowrap transition-all",
                categoria === c
                  ? "bg-orange text-white shadow-[0_6px_14px_-4px_rgba(217,105,14,.55)]"
                  : "bg-[#F1E9DF] text-dark",
              )}
            >
              {c}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-2 gap-3.5 px-5">
          {lista.map((p) => (
            <ProdutoCard key={p.id} produto={p} />
          ))}
          {lista.length === 0 && <EstadoVazio busca={busca} onLimparBusca={() => setBusca("")} />}
        </div>
      </div>
      <CarrinhoFlutuante />
      <BottomNav />
    </PhoneShell>
  );
}

function ProdutoCard({ produto: p }: { produto: Produto }) {
  const { itens, adicionarItem, decrementarItem } = useCarrinho();
  const { href } = useLoja();
  const temTamanhos = p.tamanhos.length > 0;
  const quantidade = itens.find((i) => i.produto.id === p.id && !i.tamanho && i.observacoes === "")?.quantidade ?? 0;
  const precoExibido = temTamanhos ? Math.min(...p.tamanhos.map((t) => t.preco)) : p.preco;

  return (
    <div className="group overflow-hidden rounded-2xl bg-card shadow-[0_2px_6px_rgba(34,30,28,.05),0_10px_24px_-8px_rgba(34,30,28,.16)]">
      <Link href={href(`/produto/${p.id}`)} className="block text-inherit no-underline">
        <div className="relative h-24 w-full overflow-hidden bg-[#EFEAE3]">
          {p.imagem_url && (
            <Image
              src={p.imagem_url}
              alt={p.nome}
              fill
              sizes="200px"
              className="object-cover transition-transform duration-300 group-hover:scale-105"
            />
          )}
          {!p.disponivel_hoje && (
            <span className="absolute top-2 left-2 rounded-full bg-dark/80 px-2 py-0.5 text-[0.62rem] font-extrabold text-white">
              Indisponível hoje
            </span>
          )}
        </div>
        <div className="px-3 pt-2.5">
          <div className="text-[0.92rem] leading-tight font-extrabold">{p.nome}</div>
          {p.descricao && (
            <p className="mt-0.5 line-clamp-1 text-[0.74rem] text-ink-soft">{p.descricao}</p>
          )}
        </div>
      </Link>

      <div className="flex items-center justify-between px-3 pt-1.5 pb-3">
        <span className="text-[0.8rem] font-bold text-dark">
          {temTamanhos ? "a partir de " : ""}
          {formatMoney(precoExibido)}
        </span>

        {!p.disponivel_hoje ? null : temTamanhos ? (
          <Link
            href={href(`/produto/${p.id}`)}
            aria-label={`Escolher tamanho de ${p.nome}`}
            className="flex h-7 w-7 items-center justify-center rounded-full bg-orange text-base leading-none font-extrabold text-white active:bg-orange-deep"
          >
            +
          </Link>
        ) : quantidade === 0 ? (
          <button
            type="button"
            aria-label={`Adicionar ${p.nome}`}
            onClick={() => adicionarItem(p, null, 1, "")}
            className="flex h-7 w-7 items-center justify-center rounded-full bg-orange text-base leading-none font-extrabold text-white active:bg-orange-deep"
          >
            +
          </button>
        ) : (
          <div className="flex items-center gap-1.5 rounded-full bg-[#F1E9DF] px-1 py-1">
            <button
              type="button"
              aria-label={`Diminuir ${p.nome}`}
              onClick={() => decrementarItem(p.id, null, "")}
              className="flex h-5.5 w-5.5 items-center justify-center rounded-full bg-white text-[0.85rem] leading-none font-extrabold text-dark active:bg-line"
            >
              −
            </button>
            <span className="min-w-3.5 text-center text-[0.78rem] font-extrabold">{quantidade}</span>
            <button
              type="button"
              aria-label={`Aumentar ${p.nome}`}
              onClick={() => adicionarItem(p, null, 1, "")}
              className="flex h-5.5 w-5.5 items-center justify-center rounded-full bg-orange text-[0.85rem] leading-none font-extrabold text-white active:bg-orange-deep"
            >
              +
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

function EstadoVazio({ busca, onLimparBusca }: { busca: string; onLimparBusca: () => void }) {
  return (
    <div className="col-span-2 flex flex-col items-center gap-2.5 py-14 text-center">
      <span className="flex h-14 w-14 items-center justify-center rounded-full bg-[#F1E9DF] text-2xl">
        🔎
      </span>
      <p className="text-[0.95rem] font-extrabold text-dark">Nenhum produto encontrado</p>
      <p className="max-w-56 text-[0.82rem] text-ink-soft">
        {busca
          ? `Não achamos nada pra "${busca}". Tenta buscar com outra palavra.`
          : "Não há produtos nessa categoria no momento."}
      </p>
      {busca && (
        <button
          type="button"
          onClick={onLimparBusca}
          className="mt-1 rounded-full bg-orange px-4.5 py-2 text-[0.82rem] font-bold text-white active:bg-orange-deep"
        >
          Limpar busca
        </button>
      )}
    </div>
  );
}
