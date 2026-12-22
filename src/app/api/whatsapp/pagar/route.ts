import { NextResponse } from "next/server";
import { cobrarPedidoWhatsapp } from "@/lib/whatsapp/cobranca";
import { pedidoDoLink } from "@/lib/whatsapp/pagina-pagamento";

/** Paga no cartão um pedido que JÁ existe. Sem login: o link assinado diz qual; valor e loja saem do banco. */
export async function POST(request: Request) {
  const b = (await request.json().catch(() => null)) as { token?: string; cpf?: string; cartao?: { criptografado?: string; parcelas?: number; bandeira?: string } } | null;
  const pedido = await pedidoDoLink(b?.token);
  if (!pedido) return NextResponse.json({ error: "Link inválido ou vencido. Peça outro no WhatsApp." }, { status: 404 });
  const c = b?.cartao;
  const parcelas = Number(c?.parcelas ?? 1);
  if (!c?.criptografado || !/^[a-z0-9_]{2,30}$/.test(c.bandeira ?? "") || !Number.isInteger(parcelas) || parcelas < 1 || parcelas > 12) {
    return NextResponse.json({ error: "Dados do cartão inválidos." }, { status: 400 });
  }
  try {
    const r = await cobrarPedidoWhatsapp(pedido.pedidoId, "cartao", { criptografado: c.criptografado, parcelas, bandeira: c.bandeira }, (b?.cpf ?? "").replace(/\D/g, "").slice(0, 11));
    if (r.estado === "paga") return NextResponse.json({ status: "aprovado" });
    if (r.estado === "cartao") {
      if (r.status === "recusado") return NextResponse.json({ error: "Pagamento recusado. Tente outro cartão." }, { status: 402 });
      return NextResponse.json({ status: r.status });
    }
    const mensagem =
      r.estado === "ocupada"
        ? "Já existe um pagamento desse pedido sendo conferido. Se você pagou o Pix, não pague de novo."
        : r.estado === "falhou"
          ? r.mensagem
          : "Este pedido não pode mais ser pago.";
    return NextResponse.json({ error: mensagem }, { status: 409 });
  } catch (e) {
    console.error("[whatsapp] pagar no cartão", e instanceof Error ? e.message : e);
    return NextResponse.json({ error: "Não deu pra processar agora. Confira no WhatsApp antes de tentar de novo." }, { status: 500 });
  }
}
