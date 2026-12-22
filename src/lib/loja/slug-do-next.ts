/** Loja embutida num `?next=/l/<slug>/...`, pra login e cadastro não perderem a marca. */
export function slugDoNext(next: string | null | undefined): string | null {
  return next?.match(/^\/l\/([^/?#]+)(?:[/?#]|$)/)?.[1] ?? null;
}

/** Query string que leva a loja e o caminho de volta entre login e cadastro. */
export function comLojaENext(loja: string | null | undefined, next: string | null | undefined): string {
  const q = new URLSearchParams();
  if (loja) q.set("loja", loja);
  if (next) q.set("next", next);
  // sem q.size: não existe no Safari antes do 17
  const s = q.toString();
  return s ? `?${s}` : "";
}
