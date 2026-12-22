import { modoDemo } from "@/lib/mock/demo/modo";
import { notFound } from "next/navigation";
import { getLojaPorSlug } from "@/lib/data/lojas";
import { getProdutos } from "@/lib/data/produtos";
import { getPromocoesAdmin } from "@/lib/data/promocoes-admin";
import { getDadosEstoque } from "@/lib/data/estoque";
import { getDadosInsumos } from "@/lib/data/insumos";
import { custosDaFichaPorTamanho } from "@/lib/insumos/disponibilidade";
import { isSupabaseConfigured } from "@/lib/supabase/is-configured";
import { PromocoesView } from "./PromocoesView";

export default async function GestaoPromocoes({ params }: { params: Promise<{ lojaSlug: string }> }) {
  const { lojaSlug } = await params;
  const loja = await getLojaPorSlug(lojaSlug);
  if (!loja) notFound();

  const [promocoes, produtos, estoque, insumos] = await Promise.all([
    isSupabaseConfigured || modoDemo ? getPromocoesAdmin(loja.id) : [],
    getProdutos(loja.id),
    isSupabaseConfigured ? getDadosEstoque(loja.id) : null,
    isSupabaseConfigured ? getDadosInsumos(loja.id) : null,
  ]);
  const disponivel = new Map((estoque?.disponivel ? estoque.produtos : []).filter((e) => e.ativo).map((e) => [e.produtoId, e.saldo - e.reservado]));
  const opcoesProdutos = produtos.map((p) => ({
    id: p.id,
    nome: p.nome,
    categoria: p.categoria ?? null,
    preco: p.preco_original ?? p.preco,
    tamanhos: p.tamanhos.map((t) => ({ nome: t.nome, preco: t.preco_original ?? t.preco })),
    custosFicha: insumos ? custosDaFichaPorTamanho(insumos, p.id) : {},
    disponivel: disponivel.get(p.id) ?? null,
  }));
  const categorias = [...new Set(produtos.map((p) => p.categoria).filter((c): c is string => !!c))].sort();

  return <PromocoesView lojaId={loja.id} nomeLoja={loja.nome} promocoesIniciais={promocoes} produtos={opcoesProdutos} categorias={categorias} demonstracao={!isSupabaseConfigured} />;
}
