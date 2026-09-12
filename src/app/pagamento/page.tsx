"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { PhoneShell } from "@/components/ui/PhoneShell";
import { TopBackButton } from "@/components/ui/TopBackButton";
import { BottomActionBar } from "@/components/ui/BottomActionBar";
import { IconSearch } from "@/components/icons";
import { useCarrinho } from "@/lib/cart/cart-context";
import { usePedidos } from "@/lib/pedidos/pedidos-store";
import { criarPedidoSupabase } from "@/lib/data/pedidos-actions";
import { isSupabaseConfigured } from "@/lib/supabase/is-configured";
import { formatMoney } from "@/lib/format";
import { cn } from "@/lib/cn";

const metodos = [
  { id: "pix", label: "Pix do Mercado Pago" },
  { id: "debito", label: "Débito" },
  { id: "credito", label: "Crédito" },
] as const;

export default function Pagamento() {
  const router = useRouter();
  const { itens, total, limpar } = useCarrinho();
  const { criarPedido } = usePedidos();
  const [metodo, setMetodo] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  async function confirmar() {
    if (itens.length === 0) return;
    if (!metodo) {
      setErro("Escolha uma forma de pagamento pra continuar.");
      return;
    }
    setErro(null);

    // Checkout do Mercado Pago ainda não foi desenhado (ver Pendências no
    // CLAUDE.md) — o pedido nasce como "aguardando_pagamento" de verdade no
    // Supabase (via criar_pedido) e só um webhook do Mercado Pago, que ainda
    // não existe, avançaria isso. Sem Supabase configurado, simula a
    // confirmação de pagamento localmente pra dar pra navegar o fluxo todo.
    if (isSupabaseConfigured) {
      setEnviando(true);
      try {
        const pedidoId = await criarPedidoSupabase(itens);
        limpar();
        router.push(`/pedido/${pedidoId}`);
      } catch (e) {
        setErro("Não deu pra confirmar o pedido agora. Tente de novo em instantes.");
        setEnviando(false);
        console.error(e);
      }
      return;
    }

    const pedido = criarPedido(itens);
    limpar();
    router.push(`/pedido/${pedido.id}`);
  }

  return (
    <PhoneShell>
      <div className="pb-28">
        <div className="flex items-center justify-between px-5 pt-4.5 pb-1">
          <TopBackButton href="/cardapio" variant="inline" />
          <div className="flex h-[38px] w-[38px] items-center justify-center rounded-full bg-[#F1E9DF] text-dark">
            <IconSearch className="h-[18px] w-[18px]" />
          </div>
        </div>
        <h1 className="mt-3 mb-6 text-center font-display text-2xl font-bold">Resumo do pedido</h1>

        {itens.length === 0 ? (
          <p className="mx-5 rounded-2xl border-[1.5px] border-line px-4 py-8 text-center text-sm text-ink-soft">
            Seu carrinho está vazio. Volte pro cardápio e escolha algo gostoso.
          </p>
        ) : (
          <div className="mx-5 rounded-2xl border-[1.5px] border-line px-4.5 pt-4.5 pb-1.5">
            {itens.map((i) => (
              <div key={`${i.produto.id}-${i.observacoes}`} className="flex justify-between py-1.5 text-[0.95rem]">
                <span>
                  <span className="mr-1.5 text-ink-soft">{i.quantidade}x</span>
                  {i.produto.nome}
                </span>
                <span>{formatMoney(i.produto.preco * i.quantidade)}</span>
              </div>
            ))}
            <div className="my-3 h-px bg-line" />
            <div className="flex justify-between pb-3.5 text-[1rem] font-extrabold">
              <span>Total:</span>
              <span>{formatMoney(total)}</span>
            </div>
          </div>
        )}

        <h2 className="mt-7 mb-4.5 text-center font-display text-[1.1rem] font-bold">
          Métodos de pagamento
        </h2>
        <div className="mx-5 flex flex-col gap-3">
          {metodos.map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => {
                setMetodo(m.id);
                setErro(null);
              }}
              className={cn(
                "flex items-center justify-between rounded-2xl border-[1.5px] px-4 py-3.5 text-[0.92rem] font-extrabold tracking-wide uppercase",
                metodo === m.id ? "border-orange bg-[#FFF6EC]" : "border-line",
              )}
            >
              <span>{m.label}</span>
              <span
                className={cn(
                  "h-[18px] w-[18px] flex-none rounded-full border-2",
                  metodo === m.id ? "border-orange bg-orange shadow-[inset_0_0_0_3px_#fff]" : "border-line",
                )}
              />
            </button>
          ))}
        </div>
        {erro && <p className="mt-3.5 mx-5 text-center text-[0.8rem] text-red">{erro}</p>}
      </div>

      <BottomActionBar>
        <button className="flex-1 rounded-full bg-orange py-3.5 text-[0.98rem] font-extrabold text-white">
          {formatMoney(total)}
        </button>
        <button
          type="button"
          onClick={confirmar}
          disabled={itens.length === 0 || enviando}
          className="flex-1 rounded-full bg-dark py-3.5 text-[0.98rem] font-extrabold text-white disabled:opacity-50"
        >
          {enviando ? "Confirmando..." : "Confirmar"}
        </button>
      </BottomActionBar>
    </PhoneShell>
  );
}
