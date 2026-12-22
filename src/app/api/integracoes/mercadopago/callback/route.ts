import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createServiceRoleClient } from "@/lib/supabase/service-role";
import { appMercadoPago, consultarMercadoPago, trocarCodigo } from "@/lib/pagamento/mp-conexao";
import { lerState } from "@/lib/pagamento/mp-oauth";
import { registrarFalha } from "@/lib/saude/registrar";

/** O Mercado Pago devolve o lojista aqui com `code` e `state`. */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const ir = (caminho: string) => NextResponse.redirect(new URL(caminho, url));
  const app = appMercadoPago();
  const state = app ? lerState(url.searchParams.get("state"), app.clientSecret) : null;
  if (!state) return ir("/mesaviva/entrar");

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (user?.id !== state.u) return ir("/mesaviva/entrar");
  const { data: admin } = await supabase.rpc("is_admin_da_loja", { p_loja_id: state.l });
  if (admin !== true) return ir("/mesaviva/entrar");

  const servico = createServiceRoleClient();
  const { data: loja } = await servico.from("lojas").select("slug").eq("id", state.l).maybeSingle();
  if (!loja) return ir("/mesaviva/entrar");
  const voltar = (resultado: "ok" | "negado" | "erro") => ir(`/l/${loja.slug}/gestao/pagamentos?mp=${resultado}`);

  // uso único: quem apaga o registro é quem pode trocar o código
  const { data: estado } = await servico
    .from("mercadopago_oauth_estados")
    .delete()
    .eq("nonce", state.n)
    .eq("loja_id", state.l)
    .eq("user_id", state.u)
    .gt("expira_em", new Date().toISOString())
    .select("code_verifier")
    .maybeSingle();
  if (!estado) return voltar("erro");

  const code = url.searchParams.get("code");
  if (!code) return voltar(url.searchParams.get("error") === "access_denied" ? "negado" : "erro");

  try {
    const tokens = await trocarCodigo(code, estado.code_verifier);
    if (!tokens.publicKey || !tokens.userId) throw new Error("Resposta sem public_key ou user_id.");

    // só pra mostrar qual conta está conectada
    const eu = await consultarMercadoPago(tokens.accessToken, "/users/me").catch(() => null);
    const conta = (eu?.dados ?? {}) as { nickname?: string; email?: string };

    const { error } = await servico.rpc("mercadopago_conectar", {
      p_loja_id: state.l,
      p_mp_user_id: tokens.userId,
      p_conta_nome: conta.email ?? conta.nickname ?? null,
      p_access: tokens.accessToken,
      p_refresh: tokens.refreshToken,
      p_public_key: tokens.publicKey,
      p_expira_em: tokens.expiraEm,
    });
    if (error) throw new Error(error.message);
    return voltar("ok");
  } catch (e) {
    console.error("[mercadopago] callback", e instanceof Error ? e.message : e);
    await registrarFalha({ tipo: "cobranca", lojaId: state.l, mensagem: `Falha ao conectar o Mercado Pago: ${e instanceof Error ? e.message : e}` });
    return voltar("erro");
  }
}
