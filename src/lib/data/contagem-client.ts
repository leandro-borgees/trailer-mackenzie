"use client";

// Contagem rápida do Dashboard: leitura do produto e gravação pela RPC estoque_contar.

export interface SituacaoContagem {
  /** false = a função de contagem (ou o controle de estoque) não existe neste ambiente */
  disponivel: boolean;
  /** quantidade física registrada */
  saldo: number;
  reservado: number;
  /** unidades já baixadas por pedidos pagos que ainda não foram entregues */
  naoSairam: number;
  /** id da última movimentação do produto: junto com o saldo, diz se algo mudou */
  movimento: number;
  contadoEm: string | null;
}

export interface ServicoContagem {
  ler(produtoId: string): Promise<SituacaoContagem>;
  salvar(produtoId: string, contagem: number, visto: SituacaoContagem, chave: string): Promise<"ok" | "mudou">;
}

export function contagemSupabase(lojaId: string): ServicoContagem {
  return {
    async ler(produtoId) {
      const { createClient } = await import("@/lib/supabase/client");
      const supabase = createClient();
      const [produto, ultimo, reservas, baixadas] = await Promise.all([
        supabase.from("estoque_produtos").select("*").eq("loja_id", lojaId).eq("produto_id", produtoId).maybeSingle(),
        supabase.from("estoque_movimentos").select("id").eq("loja_id", lojaId).eq("produto_id", produtoId).order("id", { ascending: false }).limit(1),
        supabase
          .from("estoque_reservas")
          .select("quantidade, pedidos!inner(status)")
          .eq("loja_id", lojaId)
          .eq("produto_id", produtoId)
          .eq("pedidos.status", "aguardando_pagamento")
          .gt("expira_em", new Date().toISOString()),
        supabase
          .from("estoque_movimentos")
          .select("delta, pedidos!inner(status)")
          .eq("loja_id", lojaId)
          .eq("produto_id", produtoId)
          .eq("tipo", "venda")
          .in("pedidos.status", ["recebido", "em_preparo", "finalizado"]),
      ]);
      const falha = produto.error ?? ultimo.error ?? reservas.error ?? baixadas.error;
      if (falha) throw new Error("Não deu pra ler o estoque agora. Confira a conexão e tente de novo.");
      const linha = produto.data as Record<string, unknown> | null;
      if (!linha) throw new Error("Esse produto não está mais com controle de estoque.");
      return {
        // a coluna nasce na mesma migration da função
        disponivel: "contado_em" in linha,
        saldo: linha.saldo as number,
        reservado: (reservas.data ?? []).reduce((s, r) => s + r.quantidade, 0),
        naoSairam: (baixadas.data ?? []).reduce((s, m) => s - m.delta, 0),
        movimento: ultimo.data?.[0]?.id ?? 0,
        contadoEm: (linha.contado_em as string | null) ?? null,
      };
    },
    async salvar(produtoId, contagem, visto, chave) {
      const { createClient } = await import("@/lib/supabase/client");
      const { data, error } = await createClient().rpc("estoque_contar", {
        p_produto_id: produtoId,
        p_contagem: contagem,
        p_saldo_visto: visto.saldo,
        p_mov_visto: visto.movimento,
        p_chave: chave,
      });
      if (error) throw new Error(error.code === "PGRST202" ? "A contagem ainda não está disponível neste ambiente." : error.message);
      return (data as { status: "ok" | "mudou" }).status;
    },
  };
}
