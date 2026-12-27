// Os seis recursos do sistema: um cartão por assunto, com a foto do trabalho que ele resolve.
// As fotos são ilustrativas; o texto do cartão diz tudo, por isso o alt fica vazio.
import Image, { type StaticImageData } from "next/image";
import { Check } from "lucide-react";
import { cn } from "@/lib/cn";
import pedidos from "../../../public/vitrine/fotos/pedidos.webp";
import cardapio from "../../../public/vitrine/fotos/cardapio.webp";
import entrega from "../../../public/vitrine/fotos/entrega.webp";
import pagamento from "../../../public/vitrine/fotos/pagamento.webp";
import gestao from "../../../public/vitrine/fotos/gestao.webp";
import volta from "../../../public/vitrine/fotos/volta.webp";

type Recurso = { nome: string; resumo: string; foto: StaticImageData; itens: string[]; encaixe?: string; link?: { href: string; texto: string } };

const recursos: Recurso[] = [
  { nome: "Veja qual pedido preparar agora", resumo: "Tudo o que chega entra numa fila só.", foto: pedidos, encaixe: "object-bottom px-0 pb-0", itens: ["Fila única: iFood, 99Food, cardápio, WhatsApp e balcão", "Alerta sonoro no pedido novo", "Cronômetro de preparo", "Comanda impressa sozinha (80 mm)", "Modo Balcão para tablet", "Pedido por telefone"] },
  { nome: "Cardápio com o seu nome", resumo: "Seu cliente abre pelo link ou pelo QR Code.", foto: cardapio, encaixe: "object-bottom pb-0", itens: ["Link e QR Code da sua loja", "Fotos, adicionais e complementos", "Promoções", "Abre e fecha no seu horário", "Avaliações dos clientes"] },
  { nome: "Entrega sem telefonema", resumo: "A saída de cada pedido fica organizada.", foto: entrega, itens: ["Rastreio do entregador no mapa", "Taxa calculada pela distância", "Link para o seu motoboy", "Aviso de “saiu para entrega”", "Entregador do iFood quando precisar"] },
  { nome: "Do Pix ao fiado", resumo: "A loja recebe e controla o caixa.", foto: pagamento, itens: ["Pix e cartão pelo link", "Vale e dinheiro na entrega", "Venda de balcão e fiado", "Abertura e fechamento de caixa", "Cupom fiscal (NFC-e)"] },
  { nome: "A loja na palma da mão", resumo: "Estoque, custos e fechamento no mesmo lugar.", foto: gestao, itens: ["Ajudante da loja por texto ou voz", "Estoque e ficha técnica", "Calculadora de preço", "Relatórios de vendas", "Finanças por canal"] },
  { nome: "Motivo para voltar", resumo: "Quem comprou tem por que comprar de novo.", foto: volta, itens: ["Cartão fidelidade e cashback", "Cupons de desconto", "Sorteios", "Posts prontos para redes sociais"], link: { href: "#fidelidade", texto: "Ver fidelidade e cashback" } },
];

export function Recursos() {
  return (
    <div className="mx-auto mt-6 grid max-w-md gap-3 md:max-w-none md:grid-cols-2 lg:grid-cols-3">
      {recursos.map(({ nome, resumo, foto, itens, encaixe, link }) => (
        <article key={nome} className="group flex flex-col overflow-hidden rounded-3xl bg-admin-card shadow-site">
          <div className="relative aspect-[4/3] overflow-hidden bg-palco">
            <Image src={foto} alt="" fill sizes="(min-width: 1024px) 370px, (min-width: 768px) 50vw, 448px" className={cn("object-contain p-4 transition-transform duration-500 motion-safe:group-hover:scale-[1.03]", encaixe)} />
          </div>
          <div className="flex flex-1 flex-col p-6">
            <h3 className="text-[22px] leading-7 font-extrabold text-balance">{nome}</h3>
            <p className="mt-2 text-[15px] leading-6 text-admin-muted-foreground">{resumo}</p>
            <ul className="mt-4 grid gap-2.5">
              {itens.map((i) => (
                <li key={i} className="flex gap-2.5 text-[15px] leading-6">
                  <Check aria-hidden className="mt-1 size-4 shrink-0 text-admin-muted-foreground" />
                  {i}
                </li>
              ))}
            </ul>
            {link && (
              <a href={link.href} className="mt-auto flex min-h-11 items-end pt-3 font-bold underline underline-offset-4">
                {link.texto}
              </a>
            )}
          </div>
        </article>
      ))}
    </div>
  );
}
