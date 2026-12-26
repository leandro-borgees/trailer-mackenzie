import type { User } from "@supabase/supabase-js";

/** Convidado (login anônimo) não tem e-mail na conta: o que ele digitou fica nos metadados. */
export function emailDoPagador(user: Pick<User, "email" | "is_anonymous" | "user_metadata">): string {
  if (user.email) return user.email;
  return user.is_anonymous ? String(user.user_metadata?.email_contato ?? "") : "";
}

export function separarNome(completo: string): { nome: string; sobrenome: string } {
  const [nome = "", ...resto] = completo.trim().split(/\s+/);
  return { nome, sobrenome: resto.join(" ") };
}

/** O projeto aceita login anônimo? (liga no painel do Supabase). Na dúvida, não. */
export async function aceitaPedidoSemConta(): Promise<boolean> {
  try {
    const r = await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1/settings`, {
      headers: { apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY! },
    });
    return r.ok && (await r.json()).external?.anonymous_users === true;
  } catch {
    return false;
  }
}
