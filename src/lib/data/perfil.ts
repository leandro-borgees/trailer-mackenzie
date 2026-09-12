import { redirect } from "next/navigation";
import { isSupabaseConfigured } from "@/lib/supabase/is-configured";
import { perfilMock, perfilAdminMock } from "@/lib/mock/perfil";
import type { Perfil } from "@/lib/types";

export async function getPerfilAtual(): Promise<Perfil | null> {
  if (!isSupabaseConfigured) return perfilMock;

  const { createClient } = await import("@/lib/supabase/server");
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const { data, error } = await supabase
    .from("perfis")
    .select("*")
    .eq("id", user.id)
    .maybeSingle();
  if (error) throw error;
  return data;
}

/** E-mail vive em auth.users, não em `perfis` — busca separado. */
export async function getEmailAtual(): Promise<string> {
  if (!isSupabaseConfigured) return "camila.rocha@email.com";

  const { createClient } = await import("@/lib/supabase/server");
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return user?.email ?? "";
}

/** Garante um cliente logado — redireciona pro login quando o Supabase está configurado. */
export async function requireCliente(): Promise<Perfil> {
  if (!isSupabaseConfigured) return perfilMock;
  const perfil = await getPerfilAtual();
  if (!perfil) redirect("/login");
  return perfil;
}

/** Garante um admin logado — sem checagem real enquanto o backend não existe. */
export async function requireAdmin(): Promise<Perfil> {
  if (!isSupabaseConfigured) return perfilAdminMock;
  const perfil = await getPerfilAtual();
  if (!perfil) redirect("/login");
  if (!perfil.is_admin) redirect("/cardapio");
  return perfil;
}
