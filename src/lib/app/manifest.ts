import base from "../../../public/manifest.json";

/** Manifest por loja: o app instalado abre esta loja. `painel` abre a Gestão, com nome próprio
 * pra não se confundir com o do cliente no mesmo celular. */
export function montarManifest(loja: { slug: string; nome: string }, painel: boolean) {
  const inicio = `/l/${loja.slug}/${painel ? "gestao" : "cardapio"}`;
  return {
    ...base,
    id: inicio,
    start_url: inicio,
    scope: "/",
    name: painel ? `${loja.nome} (painel)` : loja.nome,
    short_name: painel ? `Painel ${loja.nome}` : loja.nome,
  };
}
