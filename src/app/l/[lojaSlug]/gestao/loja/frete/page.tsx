import { notFound } from "next/navigation";
import { getLojaPorSlug } from "@/lib/data/lojas";
import { isSupabaseConfigured } from "@/lib/supabase/is-configured";
import { FreteView } from "./FreteView";

export default async function GestaoFrete({ params }: { params: Promise<{ lojaSlug: string }> }) {
  const { lojaSlug } = await params;
  const loja = await getLojaPorSlug(lojaSlug);
  if (!loja) notFound();
  return <FreteView lojaId={loja.id} nomeLoja={loja.nome} demonstracao={!isSupabaseConfigured} />;
}
