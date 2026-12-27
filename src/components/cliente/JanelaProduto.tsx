"use client";

import { useEffect, useRef } from "react";
import { arrastavel } from "@/components/app/arrastar";
import { cn } from "@/lib/cn";
import type { ItemCarrinho } from "@/lib/cart/cart-context";
import type { Produto } from "@/lib/types";
import { ProdutoDetalhe } from "@/app/l/[lojaSlug]/produto/[id]/ProdutoDetalhe";

/** O produto numa janela: escolher no cardápio (computador) ou editar uma linha do carrinho. */
export function JanelaProduto({ produto, aberta, editar, fotoVolta, onFechar }: { produto: Produto; aberta: boolean; editar?: ItemCarrinho; fotoVolta?: boolean; onFechar: (adicionou?: boolean) => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const fecharRef = useRef(onFechar);
  useEffect(() => {
    fecharRef.current = onFechar;
  });
  const adicionou = useRef(false);
  // fechada puxando pra baixo: desce de onde está, sem a foto voltar pro cartão
  const puxou = useRef(false);
  const fotoVoltaRef = useRef(fotoVolta);
  // o "voltar" do celular fecha a folha em vez de sair do cardápio
  useEffect(() => {
    if (!window.history.state?.mvJanela) window.history.pushState({ ...window.history.state, mvJanela: true }, "");
    let espera: ReturnType<typeof setTimeout> | undefined;
    const voltou = () => {
      // no celular a folha desce antes de sumir
      const animar = window.matchMedia("(max-width: 1023px) and (prefers-reduced-motion: no-preference)").matches;
      // a foto voltando pro cartão é a própria saída
      if (!animar || (fotoVoltaRef.current && !adicionou.current && !puxou.current && "startViewTransition" in document)) return fecharRef.current(adicionou.current);
      ref.current?.classList.add("mv-saindo");
      espera = setTimeout(() => fecharRef.current(adicionou.current || puxou.current), 180);
    };
    window.addEventListener("popstate", voltou);
    return () => {
      clearTimeout(espera);
      window.removeEventListener("popstate", voltou);
    };
  }, []);
  // history.back() não é imediato: um segundo toque no × voltaria mais uma página
  const fechando = useRef(false);
  const fechar = () => {
    if (fechando.current) return;
    fechando.current = true;
    if (window.history.state?.mvJanela) window.history.back();
    else onFechar(adicionou.current);
  };

  const fecharAtual = useRef(fechar);
  useEffect(() => {
    fecharAtual.current = fechar;
  });

  useEffect(() => {
    const janela = ref.current;
    janela?.showModal();
    document.body.style.overflow = "hidden";
    const soltar =
      janela &&
      arrastavel(janela, "y", () => {
        puxou.current = true;
        fecharAtual.current();
      });
    return () => {
      soltar?.();
      document.body.style.overflow = "";
      janela?.close();
    };
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={editar ? `Editar ${produto.nome}` : produto.nome}
      onCancel={(e) => {
        e.preventDefault();
        fechar();
      }}
      onClick={(e) => e.target === e.currentTarget && fechar()}
      className={cn(
        "mv-janela m-auto max-h-[85dvh] w-[calc(100%-1.5rem)] overflow-hidden rounded-mv bg-card p-0 text-dark backdrop:bg-black/50 lg:w-[calc(100%-3rem)]",
        produto.imagem_url ? "max-w-[900px]" : "max-w-[520px]",
      )}
    >
      <div className="relative flex max-h-[85dvh] flex-col">
        <button
          type="button"
          onClick={fechar}
          aria-label="Fechar"
          className="mv-fechar absolute top-3 right-3 z-10 flex h-11 w-11 items-center justify-center rounded-full border border-line bg-card text-xl"
        >
          ×
        </button>
        <ProdutoDetalhe produto={produto} aberta={aberta} emJanela editar={editar} onAdicionado={() => {
          adicionou.current = true;
          fechar();
        }} />
      </div>
    </dialog>
  );
}
