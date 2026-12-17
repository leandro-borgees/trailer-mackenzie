import { notFound } from "next/navigation";
import { getLojaPorSlug } from "@/lib/data/lojas";
import { isSupabaseConfigured } from "@/lib/supabase/is-configured";
import { getDadosEstoque } from "@/lib/data/estoque";
import { estoqueMock } from "@/lib/mock/estoque";
import { EstoqueView } from "./EstoqueView";

export default async function EstoquePage({ params }: { params: Promise<{ lojaSlug: string }> }) {
  const { lojaSlug } = await params;
  const loja = await getLojaPorSlug(lojaSlug);
  if (!loja) notFound();

  const dados = isSupabaseConfigured ? await getDadosEstoque(loja.id) : estoqueMock();
  return <EstoqueView nomeLoja={loja.nome} dados={dados} />;
}
