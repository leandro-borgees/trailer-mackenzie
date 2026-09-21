import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { criarChavePublicaCartaoPagBank } from "@/lib/pagamento/pagbank";
import { getConfiguracaoPagamentoSecreta } from "@/lib/pagamento/configuracao";
import { ErroPagamento } from "@/lib/pagamento/tipos";

/** Chave pública nova pro SDK do PagBank criptografar o cartão no navegador
 * — exige o token secreto (da conta dessa loja), por isso precisa ser gerada
 * aqui no servidor. */
export async function GET(request: Request) {
  const lojaId = new URL(request.url).searchParams.get("lojaId");
  if (!lojaId) return NextResponse.json({ error: "Loja não informada." }, { status: 400 });

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Não autenticado." }, { status: 401 });

  try {
    const secreta = await getConfiguracaoPagamentoSecreta(lojaId);
    const publicKey = await criarChavePublicaCartaoPagBank({
      token: secreta.pagbankToken ?? "",
      ambiente: secreta.pagbankAmbiente,
    });
    return NextResponse.json({ publicKey });
  } catch (e) {
    const mensagem = e instanceof ErroPagamento ? e.message : "Não foi possível preparar o pagamento com cartão.";
    return NextResponse.json({ error: mensagem }, { status: 502 });
  }
}
