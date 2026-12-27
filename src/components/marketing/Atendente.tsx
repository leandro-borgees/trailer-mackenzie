// O pedido inteiro pelo WhatsApp: a conversa, a comanda que sai dela e os quatro momentos.
import Image from "next/image";
import { Check, Copy, CheckCheck } from "lucide-react";
import { Comanda } from "./Comanda";
import { AoAparecer } from "./Pecas";
import { Logo } from "./Vitrine";
import { Conversa, Fala } from "./Zap";
import { pedido } from "./exemplo";
import lanche from "../../../public/vitrine/bastidor/lanche-cliente.webp";

const passos = [
  { titulo: "Ele pede", texto: "Por texto, áudio ou foto, do jeito que fala." },
  { titulo: "Ele paga", texto: "Pix ali na conversa, ou cartão por um link." },
  { titulo: "Ele é avisado", texto: "Sem precisar perguntar, e sem você parar para responder." },
  { titulo: "Ele recebe", texto: "Em casa ou no balcão, ele sabe a hora certa." },
];

const garantias = ["Sem menu de robô nem “digite 1”", "Faz o pedido do começo ao fim, sozinho", "Atende vários clientes ao mesmo tempo", "O pedido pago cai direto na sua fila"];

export function Atendente() {
  return (
    <>
      <div className="grid gap-8 lg:grid-cols-[1.25fr_.75fr] lg:items-end lg:gap-12">
        <div>
          <h2 className="text-[31px] leading-[1.12] font-extrabold text-balance sm:text-[52px]">
            <span className="block">Chegou mensagem?</span> <span className="block text-mostarda">Ele tira o pedido e cobra.</span>
          </h2>
          <p className="mt-5 max-w-xl text-lg leading-8 text-pretty text-white/85">É o seu atendente virtual no WhatsApp. Atendimento 100% humanizado: conversa como gente e avisa cada passo, sozinho.</p>
        </div>
        <ul className="grid gap-3 border-t border-white/20 pt-6 font-semibold sm:grid-cols-2 lg:grid-cols-1 lg:border-t-0 lg:border-l lg:pt-0 lg:pl-8">
          {garantias.map((g) => (
            <li key={g} className="flex items-center gap-3">
              <Check aria-hidden className="size-5 shrink-0 text-mostarda" />
              {g}
            </li>
          ))}
        </ul>
      </div>

      <div className="mt-10 grid gap-8 md:grid-cols-[minmax(0,400px)_minmax(0,1fr)] md:items-start lg:justify-center lg:gap-16 lg:grid-cols-[400px_420px]">
        <AoAparecer className="mx-auto w-full max-w-[400px]">
          <Conversa rotulo="Conversa de exemplo: o cliente pede, paga no Pix e é avisado" dia="HOJE">
            <li className="vt-fala tf-balao tf-balao-saida relative w-[78%] justify-self-end rounded-lg rounded-tr-none bg-zap-saida p-1 shadow-sm">
              <Image src={lanche} alt="Foto enviada pelo cliente: lanche com bacon segurado na mão" sizes="280px" className="aspect-[4/3.4] w-full rounded-md object-cover" />
              <p className="px-1.5 pt-1 text-[15px] leading-[1.4] text-navy">
                <span className="sr-only">Cliente: </span>boa noite! {pedido.qtd} desse aí, {pedido.obs} pfv
              </p>
              <p className="flex items-center justify-end gap-1 px-1.5 text-[11px] text-admin-muted-foreground">
                19:42 <CheckCheck aria-hidden className="size-4 text-zap-check" />
              </p>
            </li>
            <Fala de="loja" hora="19:42">
              Boa noite! Anotei: <b>{pedido.qtd}× {pedido.item}</b>, {pedido.obs}. Entrega ou retirada?
            </Fala>
            <Fala de="cliente" hora="19:43">entrega</Fala>
            <Fala de="loja" hora="19:43">
              Ficou {pedido.total} com a entrega. Pix ou cartão?
            </Fala>
            <Fala de="cliente" hora="19:43">pix</Fala>
            <Fala de="loja" hora="19:44">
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

        <div className="grid gap-8 md:sticky md:top-28">
          <div>
            <p className="mb-3 text-center text-sm font-bold text-mostarda">E o pedido cai na fila, sem ninguém digitar nada</p>
            <AoAparecer>
              <Comanda className="vt-comanda mx-auto max-w-[320px] -rotate-1" />
            </AoAparecer>
          </div>
          <ol className="grid gap-4 sm:grid-cols-2 md:grid-cols-1 lg:grid-cols-2">
            {passos.map((p, i) => (
              <li key={p.titulo} className="flex gap-3">
                <span className="grid size-8 shrink-0 place-items-center rounded-full bg-mostarda text-sm font-extrabold text-navy">{i + 1}</span>
                <span>
                  <b className="block leading-8">{p.titulo}</b>
                  <span className="block text-sm leading-6 text-white/80">{p.texto}</span>
                </span>
              </li>
            ))}
          </ol>
        </div>
      </div>
      <p className="mt-6 text-center text-sm text-white/70">Loja, conversa e pedido de exemplo.</p>
    </>
  );
}
