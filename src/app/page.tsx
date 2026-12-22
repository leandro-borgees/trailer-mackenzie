import { redirect } from "next/navigation";

// Loja que a raiz do site ("/") redireciona — preserva QR codes/bookmarks
// físicos do Trailer do Erivan que ainda apontam pro domínio sem /l/<slug>.
const LOJA_PADRAO_SLUG = process.env.NEXT_PUBLIC_LOJA_PADRAO_SLUG ?? "trailer-do-erivan";

export default function Capa() {
  redirect(`/l/${LOJA_PADRAO_SLUG}/cardapio`);
}
