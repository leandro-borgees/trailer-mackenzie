import { modoDemo, vazia } from "@/lib/mock/demo/modo";
import { notFound } from "next/navigation";
import { getLojaPorSlug } from "@/lib/data/lojas";
import { isSupabaseConfigured } from "@/lib/supabase/is-configured";
import { getProdutos, getVendasPorProduto } from "@/lib/data/produtos";
import { getOrdemCategorias } from "@/lib/data/loja-config";
import { getDadosEstoque } from "@/lib/data/estoque";
import { getDadosInsumos } from "@/lib/data/insumos";
import { getInfoIfoodCardapio } from "@/lib/data/ifood-cardapio";
import { AdminCardapioSupabase } from "./AdminCardapioSupabase";
import { AdminCardapioMock } from "./AdminCardapioMock";

export default async function AdminCardapio({ params }: { params: Promise<{ lojaSlug: string }> }) {
  const { lojaSlug } = await params;
  const loja = await getLojaPorSlug(lojaSlug);
  if (!loja) notFound();

  if (isSupabaseConfigured) {
    const [produtos, vendasPorProduto, estoque, insumos, ifood, ordemCategorias] = await Promise.all([getProdutos(loja.id, { incluirRascunhos: true }), getVendasPorProduto(loja.id), getDadosEstoque(loja.id), getDadosInsumos(loja.id), getInfoIfoodCardapio(loja.id).catch(() => undefined), getOrdemCategorias(loja.id)]);
    return (
      <AdminCardapioSupabase
        lojaId={loja.id}
        nomeLoja={loja.nome}
        produtosIniciais={produtos}
        vendasPorProduto={vendasPorProduto}
        estoque={estoque}
        insumos={insumos}
        ifood={ifood}
        ordemCategoriasInicial={ordemCategorias}
      />
    );
  }

  return <AdminCardapioMock nomeLoja={loja.nome} vazio={modoDemo && vazia(loja.id)} />;
}
