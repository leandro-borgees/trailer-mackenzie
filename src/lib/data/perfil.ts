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
    .select("id, nome, sobrenome, celular, notificacoes_cardapio, criado_em")
    .eq("id", user.id)
    .maybeSingle();
  if (error) throw error;
  return data;
}

// Login do cliente final carrega a loja no endereço (/login?loja=slug); sem ela a
// tela de login não sabe de quem é o cardápio.
const loginCliente = (lojaSlug?: string) => (lojaSlug ? `/login?loja=${lojaSlug}` : "/login");
// Login do lojista/super-admin: tela própria do site do TeiFood (layout normal, não o cartão de celular).
const LOGIN_LOJISTA = "/entrar";

/** Garante um cliente logado — redireciona pro login quando não há sessão. */
export async function requireCliente(lojaSlug?: string): Promise<Perfil> {
  if (mockPermitido()) return perfilMock;
  const perfil = await getPerfilAtual();
  if (!perfil) redirect(loginCliente(lojaSlug));
  return perfil;
}

// combina o requireCliente com a busca do e-mail (que vive em auth.users, não
// em `perfis`) num único getUser(), evitando duas chamadas de rede pro Auth
// do Supabase quando as duas informações são usadas juntas (tela de perfil).
export async function requireClienteComEmail(lojaSlug?: string): Promise<{ perfil: Perfil; email: string; convidado: boolean }> {
  if (mockPermitido()) return { perfil: perfilMock, email: "camila.rocha@email.com", convidado: false };
  if (!isSupabaseConfigured) redirect(loginCliente(lojaSlug));

  const { createClient } = await import("@/lib/supabase/server");
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect(loginCliente(lojaSlug));

  const { data: perfil, error } = await supabase
    .from("perfis")
    .select("id, nome, sobrenome, celular, notificacoes_cardapio, criado_em")
    .eq("id", user.id)
    .maybeSingle();
  if (error) throw error;
  if (!perfil) redirect(loginCliente(lojaSlug));

  return { perfil, email: user.email || String(user.user_metadata?.email_contato ?? ""), convidado: user.is_anonymous ?? false };
}

/** true se o usuário logado administra essa loja (ou é super admin) — não redireciona. */
export async function souAdminDaLoja(lojaId: string): Promise<boolean> {
  if (mockPermitido()) return true;
  if (!isSupabaseConfigured) return false;

  const { createClient } = await import("@/lib/supabase/server");
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return false;

  const { data, error } = await supabase.rpc("is_admin_da_loja", { p_loja_id: lojaId });
  if (error) throw error;
  return data === true;
}

/** Garante um admin da loja logado — redireciona pro cardápio da loja quando não é. */
export async function requireAdminDaLoja(lojaSlug: string, lojaId: string): Promise<Perfil> {
  if (mockPermitido()) return perfilAdminMock;
  const perfil = await getPerfilAtual();
  if (!perfil) redirect(LOGIN_LOJISTA);
  const admin = await souAdminDaLoja(lojaId);
  if (!admin) redirect(`/l/${lojaSlug}/cardapio`);
  return perfil;
}

/** Papel do admin logado nessa loja (dono/gerente/atendente); 'dono' no mock e por padrão. */
export async function papelDaLoja(lojaId: string): Promise<"dono" | "gerente" | "atendente" | "operador"> {
  if (mockPermitido() || !isSupabaseConfigured) return "dono";

  const { createClient } = await import("@/lib/supabase/server");
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("admin_papel_da_loja", { p_loja_id: lojaId });
  if (error) throw error;
  return (data as "dono" | "gerente" | "atendente" | "operador" | null) ?? "dono";
}

/** Tira os papéis listados de uma tela — manda pro Início da Gestão. Esconder do menu não basta:
 * sem isso, dá pra abrir a tela digitando a URL direto (inclusive navegação client-side). */
export async function bloquearPapel(lojaSlug: string, lojaId: string, bloqueados: Array<"atendente" | "operador">): Promise<void> {
  const papel = await papelDaLoja(lojaId);
  if (bloqueados.includes(papel as "atendente" | "operador")) redirect(`/l/${lojaSlug}/gestao`);
}

/** Tira o atendente de uma tela de financeiro/preço — manda pro Início da Gestão. */
export async function bloquearAtendente(lojaSlug: string, lojaId: string): Promise<void> {
  await bloquearPapel(lojaSlug, lojaId, ["atendente"]);
}

/** Tira atendente E operador de uma tela financeira (gateway, repasses, relatório de receita) — o
 * operador tem Relatórios de vendas no próprio menu (RelatoriosLayout usa só bloquearAtendente), mas
 * não tem acesso a nada financeiro de verdade (Pagamentos, Finanças, Desempenho por canal). */
export async function bloquearFinanceiro(lojaSlug: string, lojaId: string): Promise<void> {
  await bloquearPapel(lojaSlug, lojaId, ["atendente", "operador"]);
}

/** Garante o super admin do SaaS logado — redireciona pro login quando não é. */
export async function requireSuperAdmin(): Promise<Perfil> {
  if (mockPermitido()) return perfilAdminMock;
  const perfil = await getPerfilAtual();
  if (!perfil) redirect(LOGIN_LOJISTA);

  const { createClient } = await import("@/lib/supabase/server");
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("is_super_admin");
  if (error) throw error;
  if (data !== true) redirect(LOGIN_LOJISTA);
  return perfil;
}
