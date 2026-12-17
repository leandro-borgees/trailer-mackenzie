/** A conexão com a 99Food só aparece pras lojas liberadas (por slug), enquanto o app é o de teste.
 * `FOOD99_LOJAS` = slugs separados por vírgula; sem a variável, só a loja de teste. */
export function loja99Liberada(slug: string): boolean {
  if (!process.env.FOOD99_APP_ID || !process.env.FOOD99_APP_SECRET) return false;
  return (process.env.FOOD99_LOJAS || "loja-teste")
    .split(",")
    .map((s) => s.trim())
    .includes(slug);
}
