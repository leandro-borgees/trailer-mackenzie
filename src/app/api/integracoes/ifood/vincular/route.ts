import { NextResponse } from "next/server";
import { createServiceRoleClient } from "@/lib/supabase/service-role";
import { exigirAdminDaLoja } from "@/lib/ifood/permissao";
import { abortarConexao, ehMerchantDuplicado, MENSAGEM_MERCHANT_DUPLICADO } from "@/lib/ifood/merchant-duplicado";

/** Quando o token enxerga várias lojas do iFood: o admin escolhe qual
 * vincular a esta loja do Trailler. Só aceita ids que o próprio iFood
 * devolveu na autorização (guardados em merchants_pendentes). */
export async function POST(request: Request) {
  const { lojaId, merchantId } = await request.json().catch(() => ({}));
  const negado = await exigirAdminDaLoja(lojaId);
  if (negado) return negado;
  if (typeof merchantId !== "string" || !merchantId) {
    return NextResponse.json({ error: "Loja do iFood não informada." }, { status: 400 });
  }

  const supabase = createServiceRoleClient();
  const { data: secreta, error: erroLeitura } = await supabase
    .from("loja_integracoes_secretas")
    .select("merchants_pendentes")
    .eq("loja_id", lojaId)
    .eq("provedor", "ifood")
    .maybeSingle();
  if (erroLeitura) return NextResponse.json({ error: "Erro ao ler a conexão." }, { status: 500 });

  const pendentes = (secreta?.merchants_pendentes ?? []) as { id: string; name: string }[];
  const escolhida = pendentes.find((m) => m.id === merchantId);
  if (!escolhida) return NextResponse.json({ error: "Loja do iFood inválida." }, { status: 400 });

  const { error } = await supabase
    .from("loja_integracoes")
    .update({
      status: "conectada",
      merchant_id: escolhida.id,
      merchant_nome: escolhida.name,
      ultimo_erro: null,
      atualizado_em: new Date().toISOString(),
    })
    .eq("loja_id", lojaId)
    .eq("provedor", "ifood");
  if (ehMerchantDuplicado(error)) {
    await abortarConexao(lojaId);
    return NextResponse.json({ error: MENSAGEM_MERCHANT_DUPLICADO }, { status: 409 });
  }
  if (error) return NextResponse.json({ error: "Não foi possível vincular." }, { status: 500 });

  await supabase.from("loja_integracoes_secretas").update({ merchants_pendentes: null }).eq("loja_id", lojaId).eq("provedor", "ifood");
  return NextResponse.json({ conectada: true });
}
