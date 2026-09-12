import { isSupabaseConfigured } from "@/lib/supabase/is-configured";
import { getLojaAberta } from "@/lib/data/loja-config";
import { LoginClient } from "./LoginClient";

export default async function Login() {
  const lojaAberta = isSupabaseConfigured ? await getLojaAberta() : true;
  return <LoginClient lojaAberta={lojaAberta} />;
}
