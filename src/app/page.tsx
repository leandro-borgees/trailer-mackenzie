import { getLojaPorSlug } from "@/lib/data/lojas";
import { CapaRedirect } from "./CapaRedirect";

// Loja que a raiz do site ("/") redireciona — preserva QR codes/bookmarks
// físicos do Trailer do Erivan que ainda apontam pro domínio sem /l/<slug>.
const LOJA_PADRAO_SLUG = process.env.NEXT_PUBLIC_LOJA_PADRAO_SLUG ?? "trailer-do-erivan";

export default async function Capa() {
  const loja = await getLojaPorSlug(LOJA_PADRAO_SLUG);
  return <CapaRedirect nome={loja?.nome ?? "Carregando..."} corPrimaria={loja?.cor_primaria ?? "#ff7a00"} lojaSlug={LOJA_PADRAO_SLUG} />;
}
