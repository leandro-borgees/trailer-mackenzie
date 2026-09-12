import { createBrowserClient } from "@supabase/ssr";

function novoCliente() {
  return createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
  );
}

// Singleton: recriar o cliente a cada chamada gerava um GoTrueClient novo
// (com sua própria resolução de sessão) toda vez, o que descobrimos causar
// uma corrida real com o Realtime — se um canal é assinado antes da sessão
// resolver pela primeira vez, o token de acesso não é enviado no "join" e o
// RLS trata a conexão como anônima, sem nenhum erro visível.
let client: ReturnType<typeof novoCliente> | undefined;

export function createClient() {
  client ??= novoCliente();
  return client;
}
