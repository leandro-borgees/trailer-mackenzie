import { DIAS_SEMANA, type CanalParaIfood, type ContextoIfood, type DiaSemanaIfood, type HorarioParaIfood } from "./catalogo-escrita";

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

/** Lê `horarios` de uma requisição (formato errado = null; a validação de hora e de dia vazio fica em `validarItem`). */
export function lerHorarios(entrada: unknown): HorarioParaIfood[] | null {
  if (entrada === undefined || entrada === null) return [];
  if (!Array.isArray(entrada)) return null;
  const lista: HorarioParaIfood[] = [];
  for (const h of entrada) {
    const x = h as { dias?: unknown; inicio?: unknown; fim?: unknown } | null;
    if (!x || !Array.isArray(x.dias) || typeof x.inicio !== "string" || typeof x.fim !== "string") return null;
    if (!x.dias.every((d) => DIAS_SEMANA.includes(d as DiaSemanaIfood))) return null;
    lista.push({ dias: [...new Set(x.dias as DiaSemanaIfood[])], inicio: x.inicio, fim: x.fim });
  }
  return lista;
}
