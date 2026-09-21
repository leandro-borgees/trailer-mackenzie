import { notFound } from "next/navigation";
import { getLojaPorSlug } from "@/lib/data/lojas";
import { isSupabaseConfigured } from "@/lib/supabase/is-configured";
import { getProdutos } from "@/lib/data/produtos";
import { AdminCardapioSupabase } from "./AdminCardapioSupabase";
import { AdminCardapioMock } from "./AdminCardapioMock";

export default async function AdminCardapio({ params }: { params: Promise<{ lojaSlug: string }> }) {
  const { lojaSlug } = await params;
  const loja = await getLojaPorSlug(lojaSlug);
  if (!loja) notFound();

  if (isSupabaseConfigured) {
    const produtos = await getProdutos(loja.id);
    return <AdminCardapioSupabase lojaId={loja.id} nomeLoja={loja.nome} produtosIniciais={produtos} />;
  }

  return <AdminCardapioMock nomeLoja={loja.nome} />;
}
