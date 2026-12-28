// O pedido inteiro pelo WhatsApp: a conversa e a comanda que sai dela.
import Image from "next/image";
import { Check, Copy, CheckCheck } from "lucide-react";
import { Comanda } from "./Comanda";
import { AoAparecer } from "./Pecas";
import { Logo } from "./Vitrine";
import { Conversa, Fala } from "./Zap";
import { pedido } from "./exemplo";
import lanche from "../../../public/vitrine/bastidor/lanche-cliente.webp";

const garantias = ["Sem menu de robô nem “digite 1”", "Faz o pedido do começo ao fim, sozinho", "Atende vários clientes ao mesmo tempo", "O pedido pago cai direto na sua fila"];

export function Atendente() {
  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,400px)] lg:items-center lg:gap-16">
      <div className="min-w-0">
        <h2 className="text-[31px] leading-[1.12] font-extrabold text-balance sm:text-[46px]">
          <span className="block">Chegou mensagem?</span> <span className="block">Ele tira o pedido e cobra.</span>
        </h2>
        <p className="mt-4 max-w-xl text-lg leading-8 text-pretty text-admin-muted-foreground">É o seu atendente virtual no WhatsApp. Atendimento 100% humanizado: conversa como gente e avisa cada passo, sozinho.</p>
        <ul className="mt-6 grid gap-3 font-semibold">
          {garantias.map((g) => (
            <li key={g} className="flex items-center gap-3">
              <Check aria-hidden className="size-5 shrink-0 text-ganho" />
              {g}
            </li>
          ))}
        </ul>
        <AoAparecer className="mt-8 hidden lg:block">
          <Comanda className="vt-comanda max-w-[300px] -rotate-1" />
        </AoAparecer>
      </div>

      <div className="min-w-0">
        <AoAparecer className="mx-auto w-full max-w-[400px]">
          <Conversa rotulo="Conversa de exemplo: o cliente pede, paga no Pix e é avisado" dia="HOJE">
            <li className="vt-fala tf-balao tf-balao-saida relative w-[78%] justify-self-end rounded-lg rounded-tr-none bg-zap-saida p-1 shadow-sm">
              <Image src={lanche} alt="Foto enviada pelo cliente: lanche com bacon segurado na mão" sizes="280px" className="aspect-[16/10] w-full rounded-md object-cover" />
              <p className="px-1.5 pt-1 text-[15px] leading-[1.4] text-navy">
                <span className="sr-only">Cliente: </span>boa noite! {pedido.qtd} desse aí, {pedido.obs}. entrega, no pix
              </p>
              <p className="flex items-center justify-end gap-1 px-1.5 text-[11px] text-admin-muted-foreground">
                19:42 <CheckCheck aria-hidden className="size-4 text-zap-check" />
              </p>
            </li>
            <Fala de="loja" hora="19:42">
              Anotei: <b>{pedido.qtd}× {pedido.item}</b>, {pedido.obs}. Com a entrega fica {pedido.total}.
            </Fala>
            <Fala de="loja" hora="19:43">
              Te mando o código aqui:
              <span className="mt-1.5 block rounded-lg border border-admin-border bg-coluna p-2">
                <span className="flex items-center gap-2 text-sm font-bold">
                  <Logo marca="pix" escala={0.8} /> · {pedido.total}
                </span>
                <span className="mt-1 block truncate font-mono text-[11px] text-admin-muted-foreground">00020126580014br.gov.bcb.pix…</span>
                <span aria-hidden className="mt-1.5 flex items-center justify-center gap-1.5 rounded-md bg-zap-topo py-1.5 text-sm font-bold text-white">
                  <Copy className="size-4" /> Copiar código
                </span>
              </span>
            </Fala>
            <Fala de="cliente" hora="19:44">paguei 🙏</Fala>
            <Fala de="loja" hora="19:44">
              Pagamento confirmado. Pedido <b>{pedido.numero}</b> já caiu na fila da loja. Te aviso quando sair para entrega.
            </Fala>
          </Conversa>
        </AoAparecer>
        <p className="mt-4 text-center text-sm text-admin-muted-foreground">Loja, conversa e pedido de exemplo.</p>
      </div>
    </div>
  );
}
