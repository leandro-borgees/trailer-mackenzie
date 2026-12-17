import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createServiceRoleClient } from "@/lib/supabase/service-role";
import { getConfiguracaoPagamentoSecreta } from "@/lib/pagamento/configuracao";
import { gravarTaxaMercadoPago } from "@/lib/pagamento/taxa";

/** Busca de novo, no Mercado Pago, a taxa das vendas com líquido pendente de conciliação. Só admin da loja. */
export async function POST(request: Request) {
  const corpo = (await request.json().catch(() => null)) as { lojaSlug?: string } | null;
  if (!corpo?.lojaSlug) return NextResponse.json({ error: "Loja não informada." }, { status: 400 });

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Não autenticado." }, { status: 401 });

  const { data: loja } = await supabase.from("lojas").select("id").eq("slug", corpo.lojaSlug).maybeSingle();
  if (!loja) return NextResponse.json({ error: "Loja não encontrada." }, { status: 404 });
  const { data: admin } = await supabase.rpc("is_admin_da_loja", { p_loja_id: loja.id });
  if (admin !== true) return NextResponse.json({ error: "Sem permissão." }, { status: 403 });

  const servico = createServiceRoleClient();
  const { data: pendentes, error } = await servico
    .from("transacoes")
    .select("pedido_id, pedidos!inner(pagamento_referencia)")
    .eq("loja_id", loja.id)
    .eq("taxa_pendente", true)
    .neq("status", "cancelado")
    .order("criado_em", { ascending: false })
    .limit(20);
  if (error) return NextResponse.json({ error: "Não foi possível ler as vendas pendentes." }, { status: 500 });

  const secreta = await getConfiguracaoPagamentoSecreta(loja.id);
  let gravadas = 0;
  for (const t of (pendentes ?? []) as unknown as { pedido_id: string; pedidos: { pagamento_referencia: string | null } }[]) {
    const r = await gravarTaxaMercadoPago(secreta.mercadoPagoAccessToken, t.pedidos.pagamento_referencia ?? "", t.pedido_id, loja.id);
    if (r === "gravada") gravadas++;
  }
  return NextResponse.json({ gravadas, pendentes: (pendentes?.length ?? 0) - gravadas });
}
