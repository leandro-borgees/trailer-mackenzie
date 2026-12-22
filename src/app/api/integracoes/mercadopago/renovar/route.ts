import { NextResponse } from "next/server";
import { createServiceRoleClient } from "@/lib/supabase/service-role";
import { appMercadoPago, renovarConexao } from "@/lib/pagamento/mp-conexao";
import { RENOVAR_NA_ROTINA_MS, tabelaAusente } from "@/lib/pagamento/mp-oauth";

/** Rotina diária (pg_cron): renova os acessos antes dos 180 dias e apaga restos. Protegida por CRON_SECRET. */
export async function POST(request: Request) {
  const segredo = process.env.CRON_SECRET;
  if (!segredo || request.headers.get("authorization") !== `Bearer ${segredo}`) {
    return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
  }
  if (!appMercadoPago()) return NextResponse.json({ renovadas: 0 });

  const supabase = createServiceRoleClient();
  const limpeza = await supabase.rpc("mercadopago_limpar");
  const { data, error } = await supabase
    .from("mercadopago_conexoes")
    .select("loja_id")
    .is("desconectada_em", null)
    .lt("expira_em", new Date(Date.now() + RENOVAR_NA_ROTINA_MS).toISOString())
    .order("expira_em")
    .limit(20);
  if (error) {
    if (tabelaAusente(error)) return NextResponse.json({ renovadas: 0 });
    return NextResponse.json({ error: "Falha ao ler as conexões." }, { status: 500 });
  }
  if (limpeza.error) console.error("[mercadopago] limpar", limpeza.error.message);

  let renovadas = 0;
  for (const c of data ?? []) if (await renovarConexao(c.loja_id)) renovadas++;
  return NextResponse.json({ renovadas, falhas: (data?.length ?? 0) - renovadas });
}
