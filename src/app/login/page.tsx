import { isSupabaseConfigured } from "@/lib/supabase/is-configured";
import { getLojaAberta } from "@/lib/data/loja-config";
import { getLojaPorSlug } from "@/lib/data/lojas";
import { LoginClient } from "./LoginClient";

export default async function Login({ searchParams }: { searchParams: Promise<{ loja?: string }> }) {
  const { loja: lojaSlug } = await searchParams;
  const loja = lojaSlug ? await getLojaPorSlug(lojaSlug) : null;
  const lojaAberta = loja && isSupabaseConfigured ? await getLojaAberta(loja.id) : true;

  return <LoginClient lojaAberta={lojaAberta} lojaSlugPadrao={loja?.slug ?? null} />;
}
