// A comanda do pedido de exemplo, com serrilha, observação e o carimbo de pago.
import { Logo } from "./Vitrine";
import { loja, pedido } from "./exemplo";
import { cn } from "@/lib/cn";

export function Comanda({ className }: { className?: string }) {
  return (
    <div className={cn("drop-shadow-lg", className)}>
      <div aria-label={`Comanda do pedido ${pedido.numero}, exemplo`} role="group" className="tf-serrilha bg-white px-4 py-5 font-mono text-[13px] leading-5 text-navy">
        <p className="text-center text-base font-bold tracking-wider uppercase">{loja}</p>
        <p className="mt-1 flex flex-wrap items-center justify-center gap-x-1.5 text-center text-xs">
          Pedido {pedido.numero} · 19:44 ·
          <span className="inline-flex items-center gap-1">
            <Logo marca="whatsapp" escala={0.55} /> WhatsApp
          </span>
        </p>
        <div className="my-3 border-t border-dashed border-navy/30" />
        <p className="flex justify-between gap-3">
          <span>
            {pedido.qtd}× {pedido.item}
          </span>
          <span className="tabular-nums">{pedido.lanches.replace("R$ ", "")}</span>
        </p>
        <p className="-mx-1 my-1.5 bg-mostarda/25 px-1 font-bold uppercase">Obs: {pedido.obs}</p>
        <p className="flex justify-between gap-3">
          <span>Entrega</span>
          <span className="tabular-nums">{pedido.taxa.replace("R$ ", "")}</span>
        </p>
        <div className="my-3 border-t border-dashed border-navy/30" />
        <p className="flex justify-between gap-3 text-base font-bold">
          <span>TOTAL</span>
          <span className="tabular-nums">{pedido.total}</span>
        </p>
        <p className="flex justify-between gap-3">
          <span>Cliente</span>
          <span>{pedido.cliente}</span>
        </p>
        <p className="mt-3 ml-auto w-fit -rotate-6 rounded border-2 border-ganho px-2 py-0.5 font-bold text-ganho">PAGO · PIX</p>
      </div>
    </div>
  );
}
