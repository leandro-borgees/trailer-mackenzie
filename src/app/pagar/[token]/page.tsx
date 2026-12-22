import { modoDemo } from "@/lib/mock/demo/modo";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { formatMoney } from "@/lib/format";
import { chavePublica, pedidoDoLink } from "@/lib/whatsapp/pagina-pagamento";
import { FeitoComMesaViva } from "@/components/cliente/Marca";
import { viewportCliente } from "@/components/cliente/viewport";
import { PagarCartao } from "./PagarCartao";

export const metadata: Metadata = { title: "Pagar pedido", robots: { index: false, follow: false }, referrer: "no-referrer" };

export const viewport = viewportCliente;

export default async function Pagar({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  // demonstração: /pagar/demo (aberto), demo-pago e demo-cancelado
  const demo = modoDemo && token.startsWith("demo") ? ({ loja: "Lanches Demonstração", total: 57.9, lojaId: "mock-loja", pedidoId: "a9999999", situacao: token === "demo-pago" ? "pago" : token === "demo-cancelado" ? "cancelado" : "aberto" } as const) : null;
  const pedido = demo ?? (await pedidoDoLink(token));
  if (!pedido) notFound();
  const chave = !demo && pedido.situacao === "aberto" ? await chavePublica(pedido.lojaId) : null;

  const situacao =
    pedido.situacao === "pago"
      ? { texto: "Esse pedido já foi pago. Pode voltar pro WhatsApp.", cor: "bg-sit-pronto-suave text-sit-pronto" }
      : pedido.situacao === "cancelado"
        ? { texto: "Esse pedido foi cancelado.", cor: "bg-sit-erro-suave text-sit-erro" }
        : { texto: "O cartão não está disponível agora. Volte pro WhatsApp.", cor: "bg-sit-pendente-suave text-sit-pendente" };

  return (
    <div className="tema-cliente min-h-dvh">
      <div className="mx-auto max-w-[560px] px-4 py-8">
        <p className="text-[0.85rem] font-bold text-ink-soft">{pedido.loja}</p>
        <h1 className="font-display text-[1.6rem]">Pagar com cartão</h1>
        <p className="mt-2 text-[1.2rem] font-extrabold">Total: {formatMoney(pedido.total)}</p>
        {pedido.situacao === "aberto" && chave ? (
          <PagarCartao token={token} chave={chave} total={pedido.total} />
        ) : (
          <p className={`mt-6 rounded-mv px-4 py-6 text-center text-sm font-bold ${situacao.cor}`}>{situacao.texto}</p>
        )}
        <FeitoComMesaViva className="pt-8" />
      </div>
    </div>
  );
}
