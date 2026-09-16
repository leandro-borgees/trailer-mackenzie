import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getConfiguracaoPagamentoPublica, getConfiguracaoPagamentoSecreta } from "@/lib/pagamento/configuracao";
import { listarCartoesSalvosMercadoPago } from "@/lib/pagamento/mercadopago-clientes";

/** Customer id + cartões salvos do cliente logado no Mercado Pago — usado
 * pra inicializar o Payment Brick já com a opção de pagar com um cartão
 * salvo. Se o gateway ativo não for Mercado Pago, ou o cliente nunca tiver
 * pago com cartão antes, devolve tudo vazio (não é erro). */
export async function GET() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Não autenticado." }, { status: 401 });

  const publica = await getConfiguracaoPagamentoPublica();
  if (publica.gatewayAtivo !== "mercado_pago") {
    return NextResponse.json({ customerId: null, cardsIds: [] });
  }

  const { data: perfil } = await supabase.from("perfis").select("mercadopago_customer_id").eq("id", user.id).maybeSingle();
  const customerId = perfil?.mercadopago_customer_id ?? null;
  if (!customerId) return NextResponse.json({ customerId: null, cardsIds: [] });

  const secreta = await getConfiguracaoPagamentoSecreta();
  if (!secreta.mercadoPagoAccessToken) return NextResponse.json({ customerId: null, cardsIds: [] });

  const cardsIds = await listarCartoesSalvosMercadoPago(secreta.mercadoPagoAccessToken, customerId);
  return NextResponse.json({ customerId, cardsIds });
}
