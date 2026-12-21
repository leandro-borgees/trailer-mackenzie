import type { CanalParaIfood, ContextoIfood } from "./catalogo-escrita";

const CONTEXTOS: ContextoIfood[] = ["DEFAULT", "WHITELABEL", "INDOOR"];

/** Lê `canais` de uma requisição: ausente = nenhum canal; formato errado = null (a rota devolve 400). Nunca confia no cliente. */
export function lerCanais(entrada: unknown): CanalParaIfood[] | null {
  if (entrada === undefined || entrada === null) return [];
  if (!Array.isArray(entrada)) return null;
  const lista: CanalParaIfood[] = [];
  for (const c of entrada) {
    const x = c as { contexto?: unknown; preco?: unknown; disponivel?: unknown } | null;
    if (!x || !CONTEXTOS.includes(x.contexto as ContextoIfood)) return null;
    if (x.preco !== undefined && (typeof x.preco !== "number" || !Number.isFinite(x.preco))) return null;
    if (x.disponivel !== undefined && typeof x.disponivel !== "boolean") return null;
    if (x.preco === undefined && x.disponivel === undefined) continue;
    lista.push({ contexto: x.contexto as ContextoIfood, preco: x.preco as number | undefined, disponivel: x.disponivel as boolean | undefined });
  }
  return lista;
}
