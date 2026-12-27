"use client";

import { useRouter } from "next/navigation";
import { LojaShell } from "@/components/ui/LojaShell";
import { IconBack } from "@/components/icons";
import { useLoja } from "@/lib/loja/loja-context";
import type { Produto } from "@/lib/types";
import { ProdutoDetalhe } from "./ProdutoDetalhe";

export function ProdutoClient({ produto, aberta }: { produto: Produto; aberta: boolean }) {
  const router = useRouter();
  const { href, loja } = useLoja();

  // só quem chega por link direto vê esta página (do cardápio o produto abre por cima)
  const voltar = () => router.push(href("/cardapio"));

  return (
    <LojaShell>
      <div className="mx-auto max-w-[640px] px-4 pt-4 lg:max-w-[1120px] lg:px-6 lg:pt-7">
        <header className="mb-4 flex items-start gap-3 lg:mb-5">
          <button
            type="button"
            onClick={voltar}
            aria-label="Voltar"
            className="flex h-11 w-11 flex-none items-center justify-center rounded-lg border border-line bg-card text-dark hover:bg-bege"
          >
            <IconBack className="h-[18px] w-[18px]" />
          </button>
          <div className="min-w-0">
            <h1 className="font-display text-[1.6rem] leading-tight break-words lg:text-[1.75rem]">{produto.nome}</h1>
            <p className="mt-1 text-[0.85rem] text-ink-soft">{[loja.nome, produto.categoria].filter(Boolean).join(" · ")}</p>
          </div>
        </header>
        <ProdutoDetalhe produto={produto} aberta={aberta} onAdicionado={voltar} />
      </div>
    </LojaShell>
  );
}
