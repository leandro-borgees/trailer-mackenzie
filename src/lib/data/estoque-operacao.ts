// Estoque e ingredientes juntos, com os mesmos dados fictícios da tela de Estoque na demonstração.
import { modoDemo, semItens, vazia } from "@/lib/mock/demo/modo";
import { isSupabaseConfigured } from "@/lib/supabase/is-configured";
import { getDadosEstoque } from "@/lib/data/estoque";
import { getDadosInsumos } from "@/lib/data/insumos";
import { estoqueMock } from "@/lib/mock/estoque";
import { insumosMock } from "@/lib/mock/insumos";

export async function getDadosDeEstoque(lojaId: string) {
  if (isSupabaseConfigured && !modoDemo) {
    const [estoque, insumos] = await Promise.all([getDadosEstoque(lojaId), getDadosInsumos(lojaId)]);
    return { estoque, insumos };
  }
  if (modoDemo && vazia(lojaId)) return { estoque: semItens(estoqueMock()), insumos: semItens(insumosMock) };
  return { estoque: estoqueMock(), insumos: insumosMock };
}
