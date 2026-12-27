"use client";

import { useEffect, useRef, useState } from "react";
import { Trash2 } from "lucide-react";
import { arrastavel } from "@/components/app/arrastar";
import { despedir } from "@/components/app/despedir";
import { vibrar } from "@/lib/app/vibrar";
import Image from "next/image";
import { useLoja } from "@/lib/loja/loja-context";
import type { Produto } from "@/lib/types";
import { JanelaProduto } from "./JanelaProduto";
import { precoUnitarioItem, useCarrinho, type ItemCarrinho } from "@/lib/cart/cart-context";
import { formatMoney } from "@/lib/format";
import { Quantidade } from "./Quantidade";

export const chaveDaLinha = (i: ItemCarrinho) =>
  `${i.produto.id}-${i.tamanho?.nome ?? ""}-${i.observacoes}-${(i.opcoes ?? []).map((o) => `${o.id}x${o.quantidade}`).join(",")}`;

/** Item do carrinho com complementos, observação e ajuste de quantidade. */
export function LinhaItem({ item: i }: { item: ItemCarrinho }) {
  const { adicionarItem, decrementarItem, removerItem } = useCarrinho();
  const { loja } = useLoja();
  const [editando, setEditando] = useState<Produto | null>(null);
  const [aviso, setAviso] = useState("");
  const [buscando, setBuscando] = useState(false);
  const linha = useRef<HTMLLIElement>(null);
  // o item sai do carrinho na hora; a despedida é só um desenho dele, sem toque
  function menos() {
    if (i.quantidade === 1 && linha.current) despedir(linha.current);
    decrementarItem(i.produto.id, i.tamanho?.nome ?? null, i.observacoes, i.opcoes);
  }

  // arrastar pro lado tira a linha inteira, não uma unidade
  const corpo = useRef<HTMLDivElement>(null);
  const remover = useRef(() => {});
  useEffect(() => {
    remover.current = () => {
      vibrar();
      if (linha.current) despedir(linha.current);
      removerItem(i.produto.id, i.tamanho?.nome ?? null, i.observacoes, i.opcoes);
    };
  });
  useEffect(() => (corpo.current ? arrastavel(corpo.current, "x", () => remover.current()) : undefined), []);

  // edita com o produto de agora, não com o que ficou salvo no aparelho
  async function editar() {
    setBuscando(true);
    setAviso("");
    try {
      const r = await fetch(`/api/carrinho/produtos?lojaId=${loja.id}`, { cache: "no-store" });
      if (!r.ok) throw new Error();
      const atual = ((await r.json()).produtos as Produto[]).find((p) => p.id === i.produto.id);
      if (atual) setEditando(atual);
      else setAviso("Este item saiu do cardápio.");
    } catch {
      // sem rede (ou sem banco): edita com o que está salvo
      setEditando(i.produto);
    } finally {
      setBuscando(false);
    }
  }

  return (
    <li ref={linha} className="relative py-3.5">
      {/* só o miolo arrasta: a janela de edição, que também vive no <li>, fica de fora */}
      <div ref={corpo} className="mv-arrasta">
      <div className="flex items-start justify-between gap-3">
        {i.produto.imagem_url && (
          <div className="relative size-14 flex-none overflow-hidden rounded-lg bg-bege">
            <Image src={i.produto.imagem_url} alt="" fill sizes="56px" className="object-cover" />
          </div>
        )}
        {/* com letra grande o preço desce para baixo do nome, sem passar por cima */}
        <div className="flex min-w-0 flex-1 flex-wrap items-start justify-between gap-x-3">
        <div className="min-w-28 flex-1 break-words">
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
        <span className="ml-auto flex-none text-[0.95rem] font-extrabold">{formatMoney(precoUnitarioItem(i) * i.quantidade)}</span>
        </div>
      </div>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
      <Quantidade
        lixeira
        valor={i.quantidade}
        nome={i.produto.nome}
        onMenos={menos}
        onMais={() => adicionarItem(i.produto, i.tamanho, 1, i.observacoes, i.opcoes)}
      />
        <button type="button" onClick={editar} disabled={buscando} aria-label={`Editar ${i.produto.nome}`} className="min-h-11 px-2 text-[0.85rem] font-extrabold text-acao">
          {buscando ? "Abrindo..." : "Editar"}
        </button>
      </div>
      </div>
      <span aria-hidden className="mv-arrasta-lixo">
        <Trash2 className="size-5" />
      </span>
      {aviso && (
        <p role="alert" className="mt-1 text-[0.8rem] font-bold text-sit-erro">
          {aviso}
        </p>
      )}
      {editando && <JanelaProduto produto={editando} aberta editar={i} onFechar={() => setEditando(null)} />}
    </li>
  );
}
