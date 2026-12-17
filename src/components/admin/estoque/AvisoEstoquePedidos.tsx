"use client";

// Faixas na fila de Pedidos: pedido pago que ficou sem estoque (fora da fila até o lojista decidir) e
// produto vendido acima do saldo no iFood (o pedido continua na fila). Qualquer falha (sem banco, migration não aplicada) deixa a faixa escondida.
import { useEffect, useState } from "react";
import Link from "next/link";
import { AlertTriangle } from "lucide-react";
import { isSupabaseConfigured } from "@/lib/supabase/is-configured";
import { EVENTO_PENDENCIA_ESTOQUE } from "@/lib/estoque/eventos";

export function AvisoEstoquePedidos({ lojaSlug, atualizarQuando }: { lojaSlug: string; atualizarQuando: unknown }) {
  const [nomes, setNomes] = useState<string[]>([]);
  const [pagos, setPagos] = useState(0);
  const [versao, setVersao] = useState(0);

  useEffect(() => {
    const atualizar = () => setVersao((v) => v + 1);
    window.addEventListener(EVENTO_PENDENCIA_ESTOQUE, atualizar);
    return () => window.removeEventListener(EVENTO_PENDENCIA_ESTOQUE, atualizar);
  }, []);

  useEffect(() => {
    if (!isSupabaseConfigured) return;
    let cancelado = false;
    (async () => {
      try {
        const { createClient } = await import("@/lib/supabase/client");
        const supabase = createClient();
        const pendentes = await supabase
          .from("pedidos")
          .select("id, lojas!inner(slug)", { count: "exact", head: true })
          .eq("lojas.slug", lojaSlug)
          .eq("status", "aguardando_pagamento")
          .not("estoque_pendente_em", "is", null);
        if (!pendentes.error && !cancelado) setPagos(pendentes.count ?? 0);
        const { data, error } = await supabase
          .from("estoque_produtos")
          .select("produtos!inner(nome, lojas!inner(slug))")
          .eq("produtos.lojas.slug", lojaSlug)
          .eq("ativo", true)
          .lt("saldo", 0);
        if (error || cancelado) return;
        setNomes(((data ?? []) as unknown as { produtos: { nome: string } }[]).map((r) => r.produtos.nome));
      } catch {
        // sem aviso
      }
    })();
    return () => {
      cancelado = true;
    };
  }, [lojaSlug, atualizarQuando, versao]);

  const faixa = "flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-admin-destructive/30 bg-admin-destructive-soft px-4 py-2.5 text-sm text-admin-destructive";
  return (
    <>
    {pagos > 0 && (
      <div role="status" className={faixa}>
        <AlertTriangle className="size-5 flex-none" />
        <span>
          <b>{pagos === 1 ? "1 pedido pago está sem estoque." : `${pagos} pedidos pagos estão sem estoque.`}</b> Não foi pro preparo.
        </span>
        <Link href={`/l/${lojaSlug}/gestao/estoque`} className="font-bold underline">
          Resolver
        </Link>
      </div>
    )}
    {nomes.length > 0 && (
    <div role="status" className={faixa}>
      <AlertTriangle className="size-5 flex-none" />
      <span>
        <b>Vendido acima do estoque:</b> {nomes.join(", ")}. O pedido continua na fila.
      </span>
      <Link href={`/l/${lojaSlug}/gestao/estoque`} className="font-bold underline">
        Conferir estoque
      </Link>
    </div>
    )}
    </>
  );
}
