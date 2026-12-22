import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PhoneShell } from "@/components/ui/PhoneShell";
import { formatMoney } from "@/lib/format";
import { chavePublica, pedidoDoLink } from "@/lib/whatsapp/pagina-pagamento";
import { PagarCartao } from "./PagarCartao";

export const metadata: Metadata = { title: "Pagar pedido", robots: { index: false, follow: false }, referrer: "no-referrer" };

export default async function Pagar({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const pedido = await pedidoDoLink(token);
  if (!pedido) notFound();
  const chave = pedido.situacao === "aberto" ? await chavePublica(pedido.lojaId) : null;

  return (
    <PhoneShell>
      <div className="px-5 py-8">
        <p className="text-[0.85rem] text-ink-soft">{pedido.loja}</p>
        <h1 className="font-display text-[1.8rem] font-bold text-dark">Pagar com cartão</h1>
        <p className="mt-2 text-[1.1rem] font-extrabold">Total: {formatMoney(pedido.total)}</p>
        {pedido.situacao === "aberto" && chave ? (
          <PagarCartao token={token} chave={chave} total={pedido.total} />
        ) : (
          <p className="border border-line bg-card mt-6 rounded-2xl px-4 py-6 text-center text-sm text-ink-soft">
            {pedido.situacao === "pago"
              ? "Esse pedido já foi pago. Pode voltar pro WhatsApp."
              : pedido.situacao === "cancelado"
                ? "Esse pedido foi cancelado."
                : "O cartão não está disponível agora. Volte pro WhatsApp."}
          </p>
        )}
      </div>
    </PhoneShell>
  );
}
