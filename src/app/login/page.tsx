import { redirect } from "next/navigation";
import { isSupabaseConfigured } from "@/lib/supabase/is-configured";
import { getLojaAberta } from "@/lib/data/loja-config";
import { getLojaPorSlug } from "@/lib/data/lojas";
import { LoginClient } from "./LoginClient";

export default async function Login({ searchParams }: { searchParams: Promise<{ loja?: string; next?: string }> }) {
  const { loja: lojaSlug, next } = await searchParams;
  // Esta tela é o login do CLIENTE de uma loja (cartão de celular). Sem loja no endereço
  // quem chega aqui é lojista (sessão expirada, link antigo): vai pro login dele, que é
  // uma tela normal e responsiva.
  if (!lojaSlug && !next?.startsWith("/l/")) redirect("/mesaviva/entrar");
  const loja = lojaSlug ? await getLojaPorSlug(lojaSlug) : null;
  const lojaAberta = loja && isSupabaseConfigured ? await getLojaAberta(loja.id) : true;

  return <LoginClient lojaAberta={lojaAberta} loja={loja} />;
}
