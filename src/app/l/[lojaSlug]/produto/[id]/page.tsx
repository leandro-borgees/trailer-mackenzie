import { modoDemo } from "@/lib/mock/demo/modo";
import { notFound } from "next/navigation";
import { getProduto } from "@/lib/data/produtos";
import { getLojaPorSlug } from "@/lib/data/lojas";
import { getLojaAberta } from "@/lib/data/loja-config";
import { isSupabaseConfigured } from "@/lib/supabase/is-configured";
import { viewportCliente } from "@/components/cliente/viewport";
import { ProdutoClient } from "./ProdutoClient";

export const viewport = viewportCliente;

export default async function ProdutoPage({ params }: { params: Promise<{ lojaSlug: string; id: string }> }) {
  const { lojaSlug, id } = await params;
  const loja = await getLojaPorSlug(lojaSlug);
  if (!loja) notFound();

  const produto = await getProduto(id, loja.id, { paraCliente: true });
  if (!produto) notFound();

  const aberta = isSupabaseConfigured || modoDemo ? await getLojaAberta(loja.id) : true;

  return <ProdutoClient produto={produto} aberta={aberta} />;
}
