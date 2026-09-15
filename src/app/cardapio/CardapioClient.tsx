"use client";

import { useMemo, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { PhoneShell } from "@/components/ui/PhoneShell";
import { BottomNav } from "@/components/ui/BottomNav";
import { IconSearch, IconUser } from "@/components/icons";
import { formatMoney } from "@/lib/format";
import { cn } from "@/lib/cn";
import type { Produto } from "@/lib/types";

const ORDEM_CATEGORIAS = ["Promoções", "Lanches", "Bebidas", "Sobremesas"];

export function CardapioClient({ produtos, nome }: { produtos: Produto[]; nome: string }) {
  const [categoria, setCategoria] = useState("Todos");
  const [busca, setBusca] = useState("");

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

  return (
    <PhoneShell>
      <div className="pb-24">
        <div className="flex items-center justify-between px-5 pt-5.5 pb-4">
          <div>
            <h1 className="font-display text-2xl font-bold">Olá, {nome}</h1>
            <p className="mt-0.5 text-sm text-ink-soft">peça sua comida favorita!</p>
          </div>
          <Link
            href="/perfil"
            aria-label="Perfil"
            className="flex h-[46px] w-[46px] flex-none items-center justify-center rounded-full bg-linear-to-br from-[#F2A24A] to-orange-deep text-white shadow-[0_8px_18px_-6px_rgba(217,105,14,.55)]"
          >
            <IconUser className="h-5 w-5" />
          </Link>
        </div>

        <div className="relative mx-5 mb-4">
          <IconSearch className="pointer-events-none absolute top-1/2 left-3.5 h-[18px] w-[18px] -translate-y-1/2 text-ink-soft" />
          <input
            type="text"
            placeholder="Busca"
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
            <Link
              key={p.id}
              href={`/produto/${p.id}`}
              className="group block overflow-hidden rounded-2xl bg-card text-inherit no-underline shadow-[0_2px_6px_rgba(34,30,28,.05),0_10px_24px_-8px_rgba(34,30,28,.16)] transition-transform active:scale-[0.98]"
            >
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
              <div className="px-3 pt-2.5 pb-3.5">
                <div className="text-[0.92rem] leading-tight font-extrabold">{p.nome}</div>
                <div className="mt-0.5 text-[0.78rem] text-ink-soft">
                  a partir de {formatMoney(p.preco)}
                </div>
              </div>
            </Link>
          ))}
          {lista.length === 0 && (
            <p className="col-span-2 py-10 text-center text-sm text-ink-soft">
              Nenhum produto encontrado.
            </p>
          )}
        </div>
      </div>
      <BottomNav />
    </PhoneShell>
  );
}
