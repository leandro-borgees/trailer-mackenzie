// Só entra no anúncio arquivo que esta loja enviou, ou foto de produto dela. Puro.
export const BUCKET_ANUNCIOS = "anuncios-midia";

export const arquivoDaLoja = (url: string, lojaId: string, base: string, buckets: string[] = [BUCKET_ANUNCIOS]) =>
  buckets.some((b) => url.startsWith(`${base}/storage/v1/object/public/${b}/${lojaId}/`)) && !url.includes("..");
