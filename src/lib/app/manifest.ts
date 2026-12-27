import base from "../../../public/manifest.json";
import versao from "./icones-versao.json";

/** Manifest por loja: o app instalado abre esta loja (`painel` abre a Gestão). O nome é sempre o da
 * plataforma, decisão do dono. */
export function montarManifest(loja: { slug: string }, painel: boolean) {
  const inicio = `/l/${loja.slug}/${painel ? "gestao" : "cardapio"}`;
  return {
    ...base,
    id: inicio,
    start_url: inicio,
    scope: "/",
    icons: base.icons.map((icone) => ({ ...icone, src: `${icone.src.split("?")[0]}?v=${versao.icones}` })),
  };
}
