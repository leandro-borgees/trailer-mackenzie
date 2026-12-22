"use client";

import { precoUnitarioItem, useCarrinho, type ItemCarrinho } from "@/lib/cart/cart-context";
import { formatMoney } from "@/lib/format";
import { Quantidade } from "./Quantidade";

export const chaveDaLinha = (i: ItemCarrinho) =>
  `${i.produto.id}-${i.tamanho?.nome ?? ""}-${i.observacoes}-${(i.opcoes ?? []).map((o) => `${o.id}x${o.quantidade}`).join(",")}`;

/** Item do carrinho com complementos, observação e ajuste de quantidade. */
export function LinhaItem({ item: i }: { item: ItemCarrinho }) {
  const { adicionarItem, decrementarItem } = useCarrinho();
  return (
    <li className="py-3.5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[0.95rem] leading-snug font-extrabold">
            {i.produto.nome}
            {i.tamanho && <span className="font-medium text-ink-soft"> ({i.tamanho.nome})</span>}
          </p>
          {(i.opcoes ?? []).map((o) => (
            <p key={o.id} className="text-[0.8rem] text-ink-soft">
              + {o.quantidade > 1 ? `${o.quantidade}x ` : ""}
              {o.nome}
            </p>
          ))}
          {i.observacoes.trim() && <p className="mt-0.5 text-[0.8rem] break-words text-ink-soft">Obs.: {i.observacoes}</p>}
        </div>
        <span className="flex-none text-[0.95rem] font-extrabold">{formatMoney(precoUnitarioItem(i) * i.quantidade)}</span>
      </div>
      <Quantidade
        className="mt-2"
        lixeira
        valor={i.quantidade}
        nome={i.produto.nome}
        onMenos={() => decrementarItem(i.produto.id, i.tamanho?.nome ?? null, i.observacoes, i.opcoes)}
        onMais={() => adicionarItem(i.produto, i.tamanho, 1, i.observacoes, i.opcoes)}
      />
    </li>
  );
}
