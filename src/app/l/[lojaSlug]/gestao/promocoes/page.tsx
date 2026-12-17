import { notFound } from "next/navigation";
import { getLojaPorSlug } from "@/lib/data/lojas";
import { getProdutos } from "@/lib/data/produtos";
import { getPromocoesAdmin } from "@/lib/data/promocoes-admin";
import { getDadosEstoque } from "@/lib/data/estoque";
import { isSupabaseConfigured } from "@/lib/supabase/is-configured";
import { PromocoesView } from "./PromocoesView";

export default async function GestaoPromocoes({ params }: { params: Promise<{ lojaSlug: string }> }) {
  const { lojaSlug } = await params;
  const loja = await getLojaPorSlug(lojaSlug);
  if (!loja) notFound();

  const [promocoes, produtos, estoque] = await Promise.all([
    isSupabaseConfigured ? getPromocoesAdmin(loja.id) : [],
    getProdutos(loja.id),
    isSupabaseConfigured ? getDadosEstoque(loja.id) : null,
  ]);
  const disponivel = new Map((estoque?.disponivel ? estoque.produtos : []).filter((e) => e.ativo).map((e) => [e.produtoId, e.saldo - e.reservado]));
  const opcoesProdutos = produtos.map((p) => ({
    id: p.id,
    nome: p.nome,
    categoria: p.categoria ?? null,
    preco: p.preco_original ?? p.preco,
    tamanhos: p.tamanhos.map((t) => ({ nome: t.nome, preco: t.preco_original ?? t.preco })),
    disponivel: disponivel.get(p.id) ?? null,
  }));
  const categorias = [...new Set(produtos.map((p) => p.categoria).filter((c): c is string => !!c))].sort();

  return <PromocoesView lojaId={loja.id} nomeLoja={loja.nome} promocoesIniciais={promocoes} produtos={opcoesProdutos} categorias={categorias} demonstracao={!isSupabaseConfigured} />;
}
