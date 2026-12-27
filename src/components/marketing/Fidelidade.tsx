// A recompensa como o cliente vê: cartão de carimbos e saldo dentro da conversa.
import { Coins, Gift, Ticket } from "lucide-react";
import { AoAparecer, Carimbos } from "./Pecas";
import { Conversa, Fala } from "./Zap";
import { loja, pedido } from "./exemplo";

const vantagens = [
  { Icone: Gift, titulo: "Fidelidade: cada pedido vale um carimbo", texto: "Cinco pedidos em 30 dias, no exemplo, valem R$ 25,00 de desconto." },
  { Icone: Coins, titulo: "Cashback", texto: "Parte da compra vira saldo para o próximo pedido." },
  { Icone: Ticket, titulo: "Cupons, sorteios e posts prontos", texto: "Para chamar de volta quem sumiu." },
];

export function Fidelidade() {
  return (
    <div className="mx-auto grid max-w-[1120px] gap-10 md:grid-cols-[minmax(0,1fr)_minmax(0,380px)] md:items-center lg:gap-20">
      <div className="min-w-0">
        <h2 className="text-[34px] leading-[1.1] font-extrabold text-balance sm:text-[44px] lg:text-[52px]">
          Dê um motivo pro cliente{" "}
          <span className="relative whitespace-nowrap">
            voltar
            <svg aria-hidden viewBox="0 0 120 12" preserveAspectRatio="none" className="absolute -bottom-2 left-0 h-3 w-full">
              <path d="M3 9C30 3 78 2 117 6" fill="none" className="stroke-mostarda" strokeWidth="5" strokeLinecap="round" />
            </svg>
          </span>
        </h2>
        <p className="mt-5 max-w-xl text-lg leading-8 text-admin-muted-foreground">Você escolhe a recompensa. O cliente acompanha quanto falta para ganhar.</p>
        <ul className="mt-8 grid gap-5">
          {vantagens.map(({ Icone, titulo, texto }) => (
            <li key={titulo} className="flex gap-4">
              <Icone aria-hidden className="mt-0.5 size-6 shrink-0 text-ganho" />
              <span>
                <b className="block text-lg leading-6">{titulo}</b>
                <span className="text-admin-muted-foreground">{texto}</span>
              </span>
            </li>
          ))}
        </ul>
      </div>

      <AoAparecer className="mx-auto w-full max-w-[380px]">
        <Conversa rotulo="Conversa de exemplo: a loja mostra os carimbos e o saldo de cashback" dia="QUINTA-FEIRA" campo={false}>
          <Fala de="loja" hora="20:17" className="w-full !max-w-full">
            {pedido.cliente.split(" ")[0]}, seu pedido de hoje valeu carimbo novo.
            <span className="mt-2 block rounded-xl bg-navy p-3 text-white">
              <span className="flex flex-wrap items-baseline justify-between gap-x-2">
                <b>Cartão fidelidade</b>
                <span className="font-mono text-[11px] uppercase">{loja}</span>
              </span>
              <span className="mt-3 block rounded-lg bg-white p-2.5 text-navy">
                <Carimbos />
              </span>
              <span className="mt-3 block text-sm leading-5">
                <b>3 de 5 pedidos.</b> Faltam 2 pedidos para ganhar R$ 25,00.
              </span>
            </span>
            <span className="mt-2 flex items-center justify-between gap-3 rounded-xl bg-ganho-suave px-3 py-2 text-ganho">
              <b className="text-sm">Seu cashback</b>
              <b className="text-xl tabular-nums">R$ 4,30</b>
            </span>
          </Fala>
          <Fala de="cliente" hora="20:21">boa! sexta eu peço de novo então</Fala>
          <Fala de="loja" hora="20:21">Combinado. É só pedir por aqui mesmo.</Fala>
        </Conversa>
      </AoAparecer>
    </div>
  );
}
