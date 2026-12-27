// "Tudo que o sistema faz": um cartão por função, cada um com a própria cena.
// As cenas são desenhos com dados de exemplo; só entram em cena, não são lidas.
import Image, { type StaticImageData } from "next/image";
import { Check } from "lucide-react";
import { cn } from "@/lib/cn";
import { Logo } from "./Vitrine";
import pedidos from "../../../public/vitrine/3d/cena-pedidos.webp";
import cardapio from "../../../public/vitrine/3d/cena-cardapio.webp";
import entrega from "../../../public/vitrine/3d/cena-entrega.webp";
import caixa from "../../../public/vitrine/3d/cena-caixa.webp";
import gestao from "../../../public/vitrine/3d/cena-gestao.webp";
import cliente from "../../../public/vitrine/3d/cena-cliente.webp";

type Recurso = { nome: string; foto: StaticImageData; encaixe?: string; selos?: boolean; itens: string[]; fundo: string; caixa?: string; lado?: boolean; escuro?: boolean };

// na ordem da grade: 2+1, 1+1+1 e o último na linha inteira
const recursos: Recurso[] = [
  { nome: "Todos os pedidos numa fila", foto: pedidos, fundo: "bg-navy-2", caixa: "sm:col-span-2", escuro: true, itens: ["Fila única: iFood, 99Food, cardápio, WhatsApp e balcão", "Alerta sonoro no pedido novo", "Cronômetro de preparo", "Comanda impressa sozinha (80 mm)", "Modo Balcão para tablet", "Pedido por telefone"] },
  { nome: "Cardápio com o seu nome", foto: cardapio, fundo: "bg-destaque-suave", itens: ["Link e QR code da sua loja", "Fotos, adicionais e complementos", "Promoções", "Abre e fecha no seu horário", "Avaliações dos clientes"] },
  { nome: "Entrega sem telefonema", foto: entrega, fundo: "bg-rota-suave", itens: ["Rastreio do entregador no mapa", "Taxa calculada pela distância", "Link para o seu motoboy", "Aviso de “saiu para entrega”", "Entregador do iFood quando precisar"] },
  { nome: "Do Pix ao fiado", foto: caixa, encaixe: "object-cover p-0", selos: true, fundo: "bg-ganho-suave", itens: ["Pix e cartão online", "Vale e dinheiro na entrega", "Venda de balcão e fiado", "Abertura e fechamento de caixa", "Cupom fiscal (NFC-e)"] },
  { nome: "A loja na palma da mão", foto: gestao, fundo: "bg-palco", itens: ["Ajudante da loja por texto ou voz", "Estoque e ficha técnica", "Calculadora de preço", "Relatórios de vendas", "Finanças por canal"] },
  { nome: "Motivo para voltar", foto: cliente, encaixe: "!h-auto !w-44 self-start p-0 pt-5 origin-top sm:!w-52", fundo: "bg-mostarda", caixa: "sm:col-span-2 lg:col-span-3", lado: true, itens: ["Cartão fidelidade", "Cashback", "Cupons de desconto", "Sorteios", "Posts prontos para redes sociais"] },
];

export function Recursos() {
  return (
    <div className="mt-10 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {recursos.map(({ nome, foto, encaixe, selos, itens, fundo, caixa, lado, escuro }) => (
        <article key={nome} className={cn("group flex flex-col overflow-hidden rounded-3xl shadow-site", escuro ? "bg-navy text-white" : "bg-admin-card", lado && "md:flex-row", caixa)}>
          <div aria-hidden className={cn("relative flex shrink-0 justify-center overflow-hidden", fundo, escuro ? "min-h-60 flex-1" : "h-60", lado && "md:h-auto md:min-h-64 md:w-1/2")}>
            {/* a cena preenche a área sem definir a altura do cartão */}
            <div className="absolute inset-0 flex items-center justify-center">
              <Image src={foto} alt="" sizes="(min-width: 1024px) 600px, 100vw" className={cn("h-full w-full object-contain p-3 transition-transform duration-500 motion-safe:group-hover:scale-[1.04]", encaixe)} />
            </div>
            {selos && (
              <div className="absolute inset-x-3 bottom-3 flex items-center justify-center gap-4 rounded-2xl bg-white px-4 py-2.5 shadow-lg">
                <Logo marca="pix" />
                <Logo marca="vr" />
                <Logo marca="alelo" />
              </div>
            )}
          </div>
          <div className={cn("p-6 sm:p-7", !escuro && "flex-1", lado && "md:self-center")}>
            <h3 className="text-[22px] leading-7 font-extrabold text-balance">{nome}</h3>
            <ul className={cn("mt-4 grid gap-x-5 gap-y-2.5", (caixa && !lado) && "md:grid-cols-2", lado && "lg:grid-cols-2")}>
              {itens.map((i) => (
                <li key={i} className="flex gap-2.5 text-[15px] leading-6">
                  <Check aria-hidden className={cn("mt-1 size-4 shrink-0", escuro ? "text-mostarda" : "text-admin-muted-foreground")} />
                  {i}
                </li>
              ))}
            </ul>
          </div>
        </article>
      ))}
    </div>
  );
}
