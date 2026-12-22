import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createServiceRoleClient } from "@/lib/supabase/service-role";
import { exigirAdminDaLoja } from "@/lib/ifood/permissao";
import { appMercadoPago } from "@/lib/pagamento/mp-conexao";
import { criarState, gerarVerifier, urlAutorizacao, VALIDADE_STATE_MS } from "@/lib/pagamento/mp-oauth";

/** Começa a conexão: devolve a URL de autorização do Mercado Pago. */
export async function POST(request: Request) {
  const app = appMercadoPago();
  if (!app) return NextResponse.json({ error: "Conexão com o Mercado Pago indisponível." }, { status: 404 });
  const { lojaId } = await request.json().catch(() => ({}));
  const negado = await exigirAdminDaLoja(lojaId);
  if (negado) return negado;

  const {
    data: { user },
  } = await (await createClient()).auth.getUser();
  if (!user) return NextResponse.json({ error: "Não autenticado." }, { status: 401 });

  const dados = { n: crypto.randomUUID(), l: lojaId as string, u: user.id, exp: Date.now() + VALIDADE_STATE_MS };
  const verifier = gerarVerifier();
  const { error } = await createServiceRoleClient().from("mercadopago_oauth_estados").insert({
    nonce: dados.n,
    loja_id: dados.l,
    user_id: dados.u,
    code_verifier: verifier,
    expira_em: new Date(dados.exp).toISOString(),
  });
  if (error) {
    console.error("[mercadopago] conectar", error.message);
    return NextResponse.json({ error: "Não foi possível começar a conexão." }, { status: 500 });
  }
  return NextResponse.json({ url: urlAutorizacao(app.clientId, criarState(dados, app.clientSecret), verifier) });
}
