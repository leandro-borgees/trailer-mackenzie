import { modoDemo, semItens, vazia } from "@/lib/mock/demo/modo";
import { notFound } from "next/navigation";
import { getLojaPorSlug } from "@/lib/data/lojas";
import { isSupabaseConfigured } from "@/lib/supabase/is-configured";
import { getDadosEstoque } from "@/lib/data/estoque";
import { estoqueMock } from "@/lib/mock/estoque";
import { getDadosInsumos } from "@/lib/data/insumos";
import { insumosMock } from "@/lib/mock/insumos";
import { EstoqueView } from "./EstoqueView";

export default async function EstoquePage({ params }: { params: Promise<{ lojaSlug: string }> }) {
  const { lojaSlug } = await params;
  const loja = await getLojaPorSlug(lojaSlug);
  if (!loja) notFound();

  const [dados, insumos] = isSupabaseConfigured ? await Promise.all([getDadosEstoque(loja.id), getDadosInsumos(loja.id)]) : modoDemo && vazia(loja.id) ? [semItens(estoqueMock()), semItens(insumosMock)] : [estoqueMock(), insumosMock];
  return <EstoqueView lojaId={isSupabaseConfigured ? loja.id : null} nomeLoja={loja.nome} dados={dados} insumos={insumos} />;
}
