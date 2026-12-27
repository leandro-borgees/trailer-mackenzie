"use client";

import { useEffect, useState } from "react";
import { useCarrinho } from "@/lib/cart/cart-context";
import { sugerir } from "@/lib/cardapio/sugestao";
import { formatMoney } from "@/lib/format";
import type { Produto } from "@/lib/types";

/** Sobremesa e bebida pra quem ainda não pegou, direto no resumo do pedido. */
export function Sugestoes({ lojaId }: { lojaId: string }) {
  const { itens, adicionarItem } = useCarrinho();
  const [cardapio, setCardapio] = useState<Produto[]>([]);
  useEffect(() => {
    fetch(`/api/carrinho/produtos?lojaId=${lojaId}`, { cache: "no-store" })
      .then(async (r) => (r.ok ? setCardapio((await r.json()).produtos ?? []) : undefined))
      .catch(() => {});
  }, [lojaId]);

  const lista = sugerir(cardapio, itens.map((i) => i.produto));
  if (lista.length === 0) return null;
  return (
    <div className="border-t border-line py-3">
      <h3 className="mb-2 text-[0.9rem] font-extrabold">Peça também</h3>
      <ul className="grid gap-2">
        {lista.map((p) => (
          <li key={p.id} className="flex items-center gap-3">
            {p.imagem_url && (
              // eslint-disable-next-line @next/next/no-img-element -- miniatura
              <img src={p.imagem_url} alt="" className="size-12 flex-none rounded-lg object-cover" />
            )}
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[0.9rem] font-bold">{p.nome}</span>
              <span className="block text-[0.85rem] tabular-nums">{formatMoney(p.preco)}</span>
            </span>
            <button type="button" aria-label={`Adicionar ${p.nome}`} onClick={() => adicionarItem(p, null, 1, "")} className="min-h-11 rounded-mv border border-navy px-3 text-[0.85rem] font-extrabold">
              + Adicionar
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
