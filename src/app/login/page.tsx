import { redirect } from "next/navigation";
import { isSupabaseConfigured } from "@/lib/supabase/is-configured";
import { getLojaAberta } from "@/lib/data/loja-config";
import { getLojaPorSlug } from "@/lib/data/lojas";
import { viewportCliente } from "@/components/cliente/viewport";
import { slugDoNext } from "@/lib/loja/slug-do-next";
import { LoginClient } from "./LoginClient";

export const viewport = viewportCliente;

export default async function Login({ searchParams }: { searchParams: Promise<{ loja?: string; next?: string }> }) {
  const { loja: lojaSlug, next } = await searchParams;
  // Esta tela é o login do CLIENTE de uma loja. Sem loja no endereço
  // quem chega aqui é lojista (sessão expirada, link antigo): vai pro login dele, que é
  // uma tela normal e responsiva.
  if (!lojaSlug && !next?.startsWith("/l/")) redirect("/mesaviva/entrar");
  const slug = lojaSlug ?? slugDoNext(next);
  const loja = slug ? await getLojaPorSlug(slug) : null;
  const lojaAberta = loja && isSupabaseConfigured ? await getLojaAberta(loja.id) : true;

  // com `next` o cliente está no meio de algo (ex.: checkout): o formulário fica à vista.
  return <LoginClient lojaAberta={lojaAberta || !!next} loja={loja} />;
}
