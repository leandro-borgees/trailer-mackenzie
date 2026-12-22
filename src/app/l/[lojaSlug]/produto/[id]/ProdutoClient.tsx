"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { LojaShell } from "@/components/ui/LojaShell";
import { Topo } from "@/components/cliente/Topo";
import { useLoja } from "@/lib/loja/loja-context";
import { VEIO_DO_CARDAPIO } from "@/components/cliente/volta";
import type { Produto } from "@/lib/types";
import { ProdutoDetalhe } from "./ProdutoDetalhe";

export function ProdutoClient({ produto, aberta }: { produto: Produto; aberta: boolean }) {
  const router = useRouter();
  const { href } = useLoja();

  // quem veio do cardápio volta pro mesmo ponto da lista; link direto vai pro começo.
  // A marca vale só pra esta abertura, por isso é apagada assim que lida.
  const veioDoCardapio = useRef(false);
  useEffect(() => {
    if (!sessionStorage.getItem(VEIO_DO_CARDAPIO)) return;
    veioDoCardapio.current = true;
    sessionStorage.removeItem(VEIO_DO_CARDAPIO);
  }, []);

  function voltar() {
    if (veioDoCardapio.current) router.back();
    else router.push(href("/cardapio"));
  }

  return (
    <LojaShell>
      <div className="mx-auto max-w-[640px] lg:max-w-[1100px] lg:px-6">
        <Topo titulo={produto.categoria ?? "Produto"} voltar={voltar} className="lg:px-0" />
        <ProdutoDetalhe produto={produto} aberta={aberta} onAdicionado={voltar} />
      </div>
    </LojaShell>
  );
}
