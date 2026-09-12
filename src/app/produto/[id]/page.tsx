import { notFound } from "next/navigation";
import { getProduto } from "@/lib/data/produtos";
import { ProdutoClient } from "./ProdutoClient";

export default async function ProdutoPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const produto = await getProduto(id);
  if (!produto) notFound();

  return <ProdutoClient produto={produto} />;
}
