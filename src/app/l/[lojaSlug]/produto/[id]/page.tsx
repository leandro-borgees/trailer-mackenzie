import { notFound } from "next/navigation";
import { getProduto } from "@/lib/data/produtos";
import { getLojaPorSlug } from "@/lib/data/lojas";
import { ProdutoClient } from "./ProdutoClient";

export default async function ProdutoPage({ params }: { params: Promise<{ lojaSlug: string; id: string }> }) {
  const { lojaSlug, id } = await params;
  const loja = await getLojaPorSlug(lojaSlug);
  if (!loja) notFound();

  const produto = await getProduto(id, loja.id, { paraCliente: true });
  if (!produto) notFound();

  return <ProdutoClient produto={produto} />;
}
