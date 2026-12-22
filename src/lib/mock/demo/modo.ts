// Modo demonstração: sem as variáveis do Supabase e fora de produção (scripts/demo.mjs).
// Em produção é sempre false, então nenhum dado fictício aparece num deploy.
import { isSupabaseConfigured } from "@/lib/supabase/is-configured";

export const modoDemo = !isSupabaseConfigured && process.env.NODE_ENV !== "production";

/** Loja sem dado nenhum (slug `loja-vazia`): estados vazios, fechada e sem pagamento. */
export const SLUG_VAZIO = "loja-vazia";
export const ID_VAZIO = "mock-vazia";
export const vazia = (lojaId: string) => lojaId === ID_VAZIO;

/** O mesmo objeto de demonstração com todas as listas vazias (cenário `loja-vazia`). */
export const semItens = <T extends object>(dados: T): T => Object.fromEntries(Object.entries(dados).map(([k, v]) => [k, Array.isArray(v) ? [] : v])) as T;
