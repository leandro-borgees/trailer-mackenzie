"use client";

import { useState } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { PhoneShell } from "@/components/ui/PhoneShell";
import { TopBackButton } from "@/components/ui/TopBackButton";
import { BottomActionBar } from "@/components/ui/BottomActionBar";
import { useCarrinho } from "@/lib/cart/cart-context";
import { useLoja } from "@/lib/loja/loja-context";
import { formatMoney } from "@/lib/format";
import { cn } from "@/lib/cn";
import type { Produto } from "@/lib/types";

export function ProdutoClient({ produto }: { produto: Produto }) {
  const router = useRouter();
  const { href } = useLoja();
  const { adicionarItem } = useCarrinho();
  const [quantidade, setQuantidade] = useState(1);
  const [observacoes, setObservacoes] = useState("");
  const [tamanhoId, setTamanhoId] = useState(produto.tamanhos[0]?.id ?? null);

  const tamanhoSelecionado = produto.tamanhos.find((t) => t.id === tamanhoId) ?? null;
  const precoUnitario = tamanhoSelecionado?.preco ?? produto.preco;

  function continuar() {
    adicionarItem(
      produto,
      tamanhoSelecionado ? { id: tamanhoSelecionado.id, nome: tamanhoSelecionado.nome, preco: tamanhoSelecionado.preco } : null,
      quantidade,
      observacoes,
    );
    router.push(href("/pagamento"));
  }

  return (
    <PhoneShell>
      <div className="relative pb-28">
        <div className="absolute top-4 left-4 z-10">
          <TopBackButton href={href("/cardapio")} />
        </div>

        <div className="relative h-70 w-full bg-[#EFEAE3]">
          {produto.imagem_url && (
            <Image src={produto.imagem_url} alt={produto.nome} fill sizes="430px" className="object-cover" priority />
          )}
        </div>

        <div className="px-5 py-5.5">
          <h1 className="font-display text-2xl font-bold">{produto.nome}</h1>
          {produto.descricao && (
            <p className="mt-2 text-[0.92rem] leading-relaxed text-ink-soft">{produto.descricao}</p>
          )}

          {!produto.disponivel_hoje && (
            <p className="mt-4 rounded-xl bg-red-tint px-3 py-2 text-center text-[0.82rem] font-bold text-red">
              Esse item não está disponível hoje.
            </p>
          )}

          {produto.tamanhos.length > 0 && (
            <div className="mt-6.5">
              <span className="mb-2.5 block text-[0.85rem] font-extrabold">Escolha o tamanho</span>
              <div className="flex flex-wrap gap-2.5">
                {produto.tamanhos.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setTamanhoId(t.id)}
                    className={cn(
                      "flex flex-col items-center rounded-2xl px-4 py-2.5 text-center transition-all",
                      tamanhoId === t.id
                        ? "border border-orange bg-[#FFF6EC] shadow-[0_6px_16px_-6px_rgba(217,105,14,.4)]"
                        : "cartao-suave",
                    )}
                  >
                    <span className="text-[0.86rem] font-extrabold">{t.nome}</span>
                    <span className="text-[0.74rem] text-ink-soft">{formatMoney(t.preco)}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="mt-6.5 flex flex-col items-center gap-3">
            <span className="w-full text-center text-[0.85rem] font-extrabold">Adicionar Itens</span>
            <div className="flex items-center gap-4.5">
              <button
                type="button"
                aria-label="Diminuir"
                onClick={() => setQuantidade((q) => Math.max(1, q - 1))}
                className="flex h-10 w-10 items-center justify-center rounded-xl bg-orange text-xl font-extrabold text-white shadow-[0_6px_14px_-4px_rgba(217,105,14,.5)] active:bg-orange-deep"
              >
                −
              </button>
              <span className="min-w-6 text-center font-display text-[1.4rem]">{quantidade}</span>
              <button
                type="button"
                aria-label="Aumentar"
                onClick={() => setQuantidade((q) => q + 1)}
                className="flex h-10 w-10 items-center justify-center rounded-xl bg-orange text-xl font-extrabold text-white shadow-[0_6px_14px_-4px_rgba(217,105,14,.5)] active:bg-orange-deep"
              >
                +
              </button>
            </div>
          </div>

          <div className="mt-7">
            <label htmlFor="obs" className="mb-2 block text-[0.85rem] font-extrabold">
              Observações do pedido
            </label>
            <textarea
              id="obs"
              placeholder="Ex: sem cebola, ponto da carne, etc."
              value={observacoes}
              onChange={(e) => setObservacoes(e.target.value)}
              className="min-h-18 w-full resize-y rounded-2xl border border-line/70 bg-bg px-3.5 py-3 font-body text-[0.9rem] text-dark placeholder:text-ink-soft focus:border-orange focus:bg-white focus:outline-none"
            />
          </div>
        </div>
      </div>

      <BottomActionBar>
        <button
          type="button"
          onClick={continuar}
          disabled={!produto.disponivel_hoje}
          className="flex-1 rounded-full bg-orange py-3.5 text-[0.98rem] font-extrabold text-white shadow-[0_10px_22px_-6px_rgba(217,105,14,.55)] disabled:opacity-50 disabled:shadow-none"
        >
          Continuar — {formatMoney(precoUnitario * quantidade)}
        </button>
      </BottomActionBar>
    </PhoneShell>
  );
}
