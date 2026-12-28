import type { Rascunho } from "@/lib/ads/campanha";

export interface Campanha {
  id: string;
  nome: string;
  orcamento_dia: number;
  dias: number;
  ativa: boolean;
  /** nulo nas campanhas criadas antes do passo a passo */
  config: Rascunho | null;
  criado_em: string;
}

export interface Loja {
  produtos: { id: string; nome: string; preco: number; imagem_url: string | null; categoria: string | null }[];
  promocoes: { id: string; nome: string; percentual: number; produto_id: string | null; categoria: string | null; fim: string | null }[];
  cupons: { id: string; codigo: string; tipo: "valor" | "percentual" | "frete" | "brinde"; valor: number; so_primeira_compra: boolean; expira_em: string }[];
  raioEntrega: number | null;
  temPixel: boolean;
  whatsapp: boolean;
  fotosDaLoja: string[];
}

export const cartao = "space-y-4 rounded-2xl border border-admin-border bg-admin-card p-5";
export const seletor = "h-11 w-full rounded-md border border-admin-border bg-admin-card px-3 text-sm";

/** Chamada da tela à API de anúncios: devolve o corpo ou lança a mensagem pronta pra mostrar. */
export async function api<T>(caminho: string, corpo: Record<string, unknown>): Promise<T> {
  const r = await fetch(caminho, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) }).catch(() => null);
  const json = await r?.json().catch(() => null);
  if (r?.ok) return json as T;
  throw new Error(json?.error ?? "Não deu certo agora. Tente de novo.");
}
