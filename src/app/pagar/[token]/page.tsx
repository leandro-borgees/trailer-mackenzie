import { modoDemo } from "@/lib/mock/demo/modo";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ChannelLogo } from "@/components/admin/mesaviva/origem-badge";
import { formatMoney } from "@/lib/format";
import { chavePublica, pedidoDoLink } from "@/lib/whatsapp/pagina-pagamento";
import { FeitoComTeiFood } from "@/components/cliente/Marca";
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
        : { texto: "O cartão não está disponível agora. Volte pro WhatsApp.", cor: "bg-sit-preparo-suave text-sit-preparo" };

  return (
    <div className="tema-cliente min-h-dvh">
      <header className="mv-navy flex min-h-16 items-center bg-mv-topo px-4 text-navy lg:min-h-[72px] lg:px-6">
        <p className="mx-auto w-full max-w-[960px] truncate font-display text-[1.15rem]">{pedido.loja}</p>
      </header>
      <main className="mx-auto max-w-[520px] px-4 pt-6 pb-8 lg:max-w-[1000px] lg:px-6">
        <h1 className="font-display text-[1.6rem] leading-tight">Pagamento do pedido</h1>
        <div className="mt-4 flex flex-col gap-4 lg:grid lg:grid-cols-[minmax(0,1fr)_360px] lg:items-start">
          <section aria-labelledby="resumo" className="rounded-mv border border-line bg-card p-4 shadow-(--mv-sombra) lg:order-2">
            <h2 id="resumo" className="font-display text-[1.1rem]">Resumo do pedido</h2>
            <p className="mt-3 flex justify-between border-t border-line pt-3 text-[1.15rem] font-extrabold">
              <span>Total</span>
              <span className="tabular-nums">{formatMoney(pedido.total)}</span>
            </p>
            <p className="mt-3 flex items-center gap-2 text-sm font-bold">
              {/* eslint-disable-next-line @next/next/no-img-element -- logo local pequena, sem otimização */}
              <img src="/pagamentos/mercadopago.svg" alt="" width={24} height={24} className="shrink-0" /> Mercado Pago
            </p>
          </section>
          <section aria-labelledby="cartao" className="min-w-0 rounded-mv border border-line bg-card p-4 shadow-(--mv-sombra) lg:order-1">
            <h2 id="cartao" className="font-display text-[1.1rem]">Pagar com cartão</h2>
            {pedido.situacao === "aberto" && chave ? (
              <PagarCartao token={token} chave={chave} total={pedido.total} />
            ) : (
              <div className={`mt-4 flex flex-col items-center gap-3 rounded-mv px-4 py-6 text-center text-sm font-bold ${situacao.cor}`}>
                {/* o cancelado não cita o WhatsApp */}
                {pedido.situacao !== "cancelado" && <ChannelLogo origem="whatsapp" altura={32} />}
                <p>{situacao.texto}</p>
              </div>
            )}
          </section>
        </div>
        <FeitoComTeiFood className="pt-8" />
      </main>
    </div>
  );
}
