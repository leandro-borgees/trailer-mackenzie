import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createServiceRoleClient } from "@/lib/supabase/service-role";

type Consulta = { id: string; codigo: string; tipo: string; valor: number; minimo: number; expira_em: string; produto_id: string | null; produto: string | null; erro?: string };

const paraOSite = (d: Consulta) => ({
  id: d.id,
  codigo: d.codigo,
  percentual: d.tipo === "percentual",
  valor: Number(d.valor),
  minimo: Number(d.minimo),
  expira_em: d.expira_em,
  ...(d.tipo === "frete" || d.tipo === "brinde" ? { tipo: d.tipo } : {}),
  ...(d.produto_id ? { produtoId: d.produto_id, produto: d.produto ?? undefined } : {}),
});

/** Cupons que a loja marcou pra mostrar no cardápio (só os que este visitante ainda pode usar). */
export async function GET(request: Request) {
  const lojaId = new URL(request.url).searchParams.get("lojaId") ?? "";
  if (!/^[0-9a-f-]{36}$/i.test(lojaId)) return NextResponse.json({ cupons: [] });
  const {
    data: { user },
  } = await (await createClient()).auth.getUser();
  const service = createServiceRoleClient();
  const { data } = await service.from("cupom_codigos").select("codigo").eq("loja_id", lojaId).eq("ativo", true).eq("no_cardapio", true).gt("expira_em", new Date().toISOString()).limit(6);
  const consultas = await Promise.all(
    (data ?? []).map((c) => service.rpc("cupom_codigo_consultar", { p_loja_id: lojaId, p_codigo: c.codigo, p_cliente_id: user?.id ?? "00000000-0000-0000-0000-000000000000" })),
  );
  const { data: regra } = await service.from("cashback_regras").select("percentual").eq("loja_id", lojaId).eq("ativa", true).maybeSingle();
  return NextResponse.json({ cashback: regra ? Number(regra.percentual) : null, cupons: consultas.map((r) => r.data as Consulta | null).filter((d): d is Consulta => !!d && !d.erro).map(paraOSite) });
}

/** Prévia do cupom com código. O desconto de verdade é calculado no banco, ao criar o pedido. */
export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Entre na sua conta para usar um cupom." }, { status: 401 });

  if (user.is_anonymous) return NextResponse.json({ error: "Cupom com código é para quem tem conta." }, { status: 401 });

  const corpo = (await request.json().catch(() => null)) as { lojaId?: string; codigo?: string } | null;
  const codigo = String(corpo?.codigo ?? "").trim();
  if (!corpo?.lojaId || !codigo || codigo.length > 20) return NextResponse.json({ error: "Informe o código do cupom." }, { status: 400 });

  const { data, error } = await createServiceRoleClient().rpc("cupom_codigo_consultar", { p_loja_id: corpo.lojaId, p_codigo: codigo, p_cliente_id: user.id });
  if (error || !data) return NextResponse.json({ error: "Cupom indisponível agora." }, { status: 503 });
  if (data.erro) return NextResponse.json({ error: data.erro }, { status: 404 });
  return NextResponse.json({ cupom: paraOSite(data as Consulta) });
}
