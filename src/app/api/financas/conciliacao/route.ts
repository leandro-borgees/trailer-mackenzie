import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

type Corpo = { lojaSlug?: string; acao?: string; lancamentoId?: string; pedido?: string; repasse?: string; motivo?: string; repasseId?: string; nota?: string; loteId?: string };

/** Ações manuais da conciliação (vincular, desvincular, anotar, desfazer lote). A autorização final é da RPC (is_admin_da_loja). */
export async function POST(request: Request) {
  const b = (await request.json().catch(() => null)) as Corpo | null;
  if (!b?.lojaSlug || !b.acao) return NextResponse.json({ error: "Pedido inválido." }, { status: 400 });
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  const { data: loja } = await supabase.from("lojas").select("id").eq("slug", b.lojaSlug).maybeSingle();
  if (!loja) return NextResponse.json({ error: "Loja não encontrada." }, { status: 404 });
  const { data: admin } = await supabase.rpc("is_admin_da_loja", { p_loja_id: loja.id });
  if (admin !== true) return NextResponse.json({ error: "Sem permissão." }, { status: 403 });

  let r;
  if (b.acao === "vincular" && b.lancamentoId) {
    let pedidoId: string | null = null;
    if (b.pedido?.trim()) {
      // procura no banco (sem varrer a lista inteira): prefixo do id vira faixa de uuid; ou referência exata do canal/gateway
      const entrada = b.pedido.trim().replace(/^#/, "");
      const hex = entrada.toLowerCase().replace(/-/g, "");
      let q = supabase.from("pedidos").select("id").eq("loja_id", loja.id).limit(3);
      if (/^\d{4,7}$/.test(entrada)) {
        // o número curto que aparece na tela, ou o código do canal
        q = q.or(`numero.eq.${entrada},origem_codigo.eq.${entrada},origem_pedido_id.eq.${entrada},pagamento_referencia.eq.${entrada}`);
      } else if (/^[0-9a-f]{6,32}$/.test(hex)) {
        const cheio = (c: string) => (hex + c.repeat(32 - hex.length)).replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, "$1-$2-$3-$4-$5");
        q = q.gte("id", cheio("0")).lte("id", cheio("f"));
      } else if (/^[\w.:-]{3,80}$/.test(entrada)) {
        q = q.or(`origem_codigo.eq.${entrada},origem_pedido_id.eq.${entrada},pagamento_referencia.eq.${entrada}`);
      } else return NextResponse.json({ error: "Código de pedido inválido." }, { status: 400 });
      const { data: achados } = await q;
      if (!achados || achados.length !== 1) return NextResponse.json({ error: !achados || achados.length === 0 ? "Pedido não encontrado." : "Mais de um pedido com esse código: use o código completo." }, { status: 404 });
      pedidoId = achados[0].id as string;
    }
    r = await supabase.rpc("extrato_vincular", { p_lancamento_id: b.lancamentoId, p_pedido_id: pedidoId, p_repasse: b.repasse ?? null, p_motivo: b.motivo ?? "" });
  } else if (b.acao === "desvincular" && b.lancamentoId) r = await supabase.rpc("extrato_desvincular", { p_lancamento_id: b.lancamentoId, p_motivo: b.motivo ?? "" });
  else if (b.acao === "revisar" && b.repasseId) r = await supabase.rpc("extrato_revisar", { p_loja_id: loja.id, p_repasse_id: b.repasseId, p_nota: b.nota ?? "" });
  else if (b.acao === "desfazer" && b.loteId) r = await supabase.rpc("extrato_desfazer", { p_lote_id: b.loteId, p_motivo: b.motivo ?? "" });
  else return NextResponse.json({ error: "Ação inválida." }, { status: 400 });
  if (r.error) return NextResponse.json({ error: /Informe|Escolha|Escreva|não encontrad/i.test(r.error.message) ? r.error.message : "Não foi possível concluir." }, { status: 400 });
  return NextResponse.json({ ok: true });
}
