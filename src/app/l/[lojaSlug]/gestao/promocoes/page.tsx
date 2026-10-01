import { notFound } from "next/navigation";
import { getLojaPorSlug } from "@/lib/data/lojas";
import { getProdutos } from "@/lib/data/produtos";
import { getPromocoesAdmin } from "@/lib/data/promocoes-admin";
import { PromocoesView } from "./PromocoesView";

export default async function GestaoPromocoes({ params }: { params: Promise<{ lojaSlug: string }> }) {
  const { lojaSlug } = await params;
  const loja = await getLojaPorSlug(lojaSlug);
  if (!loja) notFound();

  const [promocoes, produtos] = await Promise.all([getPromocoesAdmin(loja.id), getProdutos(loja.id)]);
  const opcoesProdutos = produtos.map((p) => ({ id: p.id, nome: p.nome, categoria: p.categoria ?? null, preco: p.preco_original ?? p.preco }));
  const categorias = [...new Set(produtos.map((p) => p.categoria).filter((c): c is string => !!c))].sort();

  return <PromocoesView lojaId={loja.id} nomeLoja={loja.nome} promocoesIniciais={promocoes} produtos={opcoesProdutos} categorias={categorias} />;
}
