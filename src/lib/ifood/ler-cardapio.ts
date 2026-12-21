// Leitura do cardápio que está no iFood (catálogos, categorias e itens) para conferência na tela. Só servidor.
import { comoConexaoId } from "@/lib/integracoes/conexoes";
import { ifoodFetch } from "./client";
import { resolverFonte } from "./importar-cardapio";
import { repetirSeTemporario } from "./repetir";
import { resumirCardapio, type ResumoCardapioIfood } from "./resumir-cardapio";

export async function lerCardapioDoIfood(lojaId: string): Promise<ResumoCardapioIfood & { conta: string }> {
  const fonte = await resolverFonte(lojaId);
  const conexao = comoConexaoId(fonte.id);
  const m = `/catalog/v2.0/merchants/${fonte.merchant_id}`;
  const catalogos = await repetirSeTemporario(() => ifoodFetch<unknown>(conexao, `${m}/catalogs`));
  const primeiro = (Array.isArray(catalogos) ? catalogos : []).find((c: { context?: string[] }) => c.context?.includes("DEFAULT")) ?? (Array.isArray(catalogos) ? catalogos[0] : undefined);
  const catalogId = (primeiro as { catalogId?: string } | undefined)?.catalogId;
  const categorias = catalogId ? await repetirSeTemporario(() => ifoodFetch<unknown>(conexao, `${m}/catalogs/${catalogId}/categories?includeItems=true`)) : [];
  return { ...resumirCardapio(catalogos, categorias), conta: fonte.nome };
}
