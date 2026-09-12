import { redirect } from "next/navigation";
import { isSupabaseConfigured } from "@/lib/supabase/is-configured";
import { perfilMock, perfilAdminMock } from "@/lib/mock/perfil";
import type { Perfil } from "@/lib/types";

// O fallback mockado (sem login real) só vale em desenvolvimento local. Se um
// deploy real (produção) subir sem as credenciais do Supabase configuradas,
// isso é um erro de configuração — precisa negar acesso, nunca liberar o
// admin/cliente sem login por engano.
function mockPermitido(): boolean {
  return !isSupabaseConfigured && process.env.NODE_ENV !== "production";
}

export async function getPerfilAtual(): Promise<Perfil | null> {
  if (mockPermitido()) return perfilMock;
  if (!isSupabaseConfigured) return null;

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

/** Garante um cliente logado — redireciona pro login quando não há sessão. */
export async function requireCliente(): Promise<Perfil> {
  if (mockPermitido()) return perfilMock;
  const perfil = await getPerfilAtual();
  if (!perfil) redirect("/login");
  return perfil;
}

// combina o requireCliente com a busca do e-mail (que vive em auth.users, não
// em `perfis`) num único getUser(), evitando duas chamadas de rede pro Auth
// do Supabase quando as duas informações são usadas juntas (tela de perfil).
export async function requireClienteComEmail(): Promise<{ perfil: Perfil; email: string }> {
  if (mockPermitido()) return { perfil: perfilMock, email: "camila.rocha@email.com" };
  if (!isSupabaseConfigured) redirect("/login");

  const { createClient } = await import("@/lib/supabase/server");
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: perfil, error } = await supabase.from("perfis").select("*").eq("id", user.id).maybeSingle();
  if (error) throw error;
  if (!perfil) redirect("/login");

  return { perfil, email: user.email ?? "" };
}

/** Garante um admin logado — redireciona pro login/cardápio quando não há sessão ou não é admin. */
export async function requireAdmin(): Promise<Perfil> {
  if (mockPermitido()) return perfilAdminMock;
  const perfil = await getPerfilAtual();
  if (!perfil) redirect("/login");
  if (!perfil.is_admin) redirect("/cardapio");
  return perfil;
}
