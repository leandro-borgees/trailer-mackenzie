"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { botaoPrincipal, botaoSecundario } from "@/components/cliente/botoes";
import { useCarrinho } from "@/lib/cart/cart-context";
import { pedirDeNovo } from "@/lib/cart/pedir-de-novo";
import { useLoja } from "@/lib/loja/loja-context";
import { cn } from "@/lib/cn";
import type { PedidoItem } from "@/lib/types";

export function PedirDeNovo({ itens }: { itens: PedidoItem[] }) {
  const { loja, href } = useLoja();
  const { adicionarItem, carregado } = useCarrinho();
  const router = useRouter();
  const [buscando, setBuscando] = useState(false);
  const [resultado, setResultado] = useState<{ avisos: string[]; somou: boolean } | null>(null);

  async function pedir() {
    setBuscando(true);
    setResultado(null);
    try {
      const resposta = await fetch(`/api/carrinho/produtos?lojaId=${loja.id}`, { cache: "no-store" });
      if (!resposta.ok) throw new Error();
      const r = pedirDeNovo(itens, (await resposta.json()).produtos);
      // soma ao que já está no carrinho
      for (const i of r.itens) adicionarItem(i.produto, i.tamanho, i.quantidade, i.observacoes, i.opcoes);
      // marca antes de navegar: o botão some e um segundo toque não soma de novo
      setResultado({ avisos: r.avisos, somou: r.itens.length > 0 });
      if (r.itens.length && r.avisos.length === 0) router.push(href("/pagamento"), { transitionTypes: ["mv-frente"] });
    } catch {
      setResultado({ avisos: ["Não deu pra conferir o cardápio agora. Tente de novo."], somou: false });
    } finally {
      setBuscando(false);
    }
  }

  // depois de somar, o botão vira o link do carrinho: tocar de novo duplicaria os itens
  return (
    <div>
      {resultado && resultado.avisos.length > 0 && (
        <div role="alert" className="mb-2 rounded-mv bg-sit-pendente-suave px-3 py-2.5 text-[0.85rem] font-bold text-sit-pendente">
          {resultado.avisos.map((a) => (
            <p key={a}>{a}</p>
          ))}
        </div>
      )}
      {resultado?.somou ? (
        <Link href={href("/pagamento")} transitionTypes={["mv-frente"]} className={cn(botaoPrincipal, "min-h-11 w-full text-[0.85rem] lg:w-auto")}>
          Ver carrinho
        </Link>
      ) : (
        <button type="button" onClick={pedir} disabled={buscando || !carregado} className={cn(botaoSecundario, "min-h-11 w-full text-[0.85rem] lg:w-auto")}>
          {buscando ? "Conferindo..." : "Pedir de novo"}
        </button>
      )}
    </div>
  );
}
