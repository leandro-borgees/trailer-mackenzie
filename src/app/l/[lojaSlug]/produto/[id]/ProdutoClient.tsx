"use client";

import { useRouter } from "next/navigation";
import { LojaShell } from "@/components/ui/LojaShell";
import { IconBack } from "@/components/icons";
import { useLoja } from "@/lib/loja/loja-context";
import type { Produto } from "@/lib/types";
import { ProdutoDetalhe } from "./ProdutoDetalhe";

export function ProdutoClient({ produto, aberta }: { produto: Produto; aberta: boolean }) {
  const router = useRouter();
  const { href } = useLoja();

  // só quem chega por link direto vê esta página (do cardápio o produto abre por cima)
  const voltar = () => router.push(href("/cardapio"));

  return (
    <LojaShell>
      <div className="mx-auto max-w-[640px] px-4 pt-4 lg:max-w-[1120px] lg:px-6 lg:pt-7">
        <button
          type="button"
          onClick={voltar}
          className="mb-3 flex min-h-11 items-center gap-1.5 rounded-full border border-line bg-card pr-4 pl-3 text-[0.9rem] font-extrabold text-dark hover:bg-bege"
        >
          <IconBack className="h-[18px] w-[18px]" />
          Cardápio
        </button>
        <ProdutoDetalhe produto={produto} aberta={aberta} onAdicionado={voltar} />
      </div>
    </LojaShell>
  );
}
