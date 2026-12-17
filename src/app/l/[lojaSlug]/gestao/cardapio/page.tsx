import { notFound } from "next/navigation";
import { getLojaPorSlug } from "@/lib/data/lojas";
import { isSupabaseConfigured } from "@/lib/supabase/is-configured";
import { getProdutos, getVendasPorProduto } from "@/lib/data/produtos";
import { getDadosEstoque } from "@/lib/data/estoque";
import { AdminCardapioSupabase } from "./AdminCardapioSupabase";
import { AdminCardapioMock } from "./AdminCardapioMock";

export default async function AdminCardapio({ params }: { params: Promise<{ lojaSlug: string }> }) {
  const { lojaSlug } = await params;
  const loja = await getLojaPorSlug(lojaSlug);
  if (!loja) notFound();

  if (isSupabaseConfigured) {
    const [produtos, vendasPorProduto, estoque] = await Promise.all([getProdutos(loja.id, { incluirRascunhos: true }), getVendasPorProduto(loja.id), getDadosEstoque(loja.id)]);
    return (
      <AdminCardapioSupabase
        lojaId={loja.id}
        nomeLoja={loja.nome}
        produtosIniciais={produtos}
        vendasPorProduto={vendasPorProduto}
        estoque={estoque}
      />
    );
  }

  return <AdminCardapioMock nomeLoja={loja.nome} />;
}
