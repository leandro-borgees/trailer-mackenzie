import Image from "next/image";
import Link from "next/link";
import { ArrowRight, BarChart3, Check, CreditCard, Link2, MenuSquare, QrCode, ShoppingBag, Store, Utensils } from "lucide-react";
import { SiteHeader, Wordmark } from "./SiteHeader";

const features = [
  { icon: MenuSquare, title: "Cardápio que dá fome", text: "Fotos, tamanhos e disponibilidade atualizados em poucos cliques." },
  { icon: ShoppingBag, title: "Pedidos organizados", text: "Acompanhe cada etapa, do recebimento até a retirada." },
  { icon: QrCode, title: "Pix e cartão", text: "Seu cliente escolhe como pagar no mesmo fluxo." },
  { icon: BarChart3, title: "Gestão clara", text: "Vendas, produtos e clientes para decidir melhor." },
];

const passos = [
  { icon: Store, n: "01", titulo: "Cadastre sua loja", texto: "Defina as informações e o endereço de retirada." },
  { icon: MenuSquare, n: "02", titulo: "Monte o cardápio", texto: "Adicione fotos, descrições, tamanhos e preços." },
  { icon: Link2, n: "03", titulo: "Compartilhe seu link", texto: "Envie no WhatsApp e transforme seguidores em pedidos." },
];

// TODO(preços): valores de exemplo vindos do protótipo — definir os planos
// reais antes de divulgar esta página (a rota está com noindex e sem links).
const planos = [
  { nome: "Essencial", preco: "R$ 79", destaque: false, itens: ["Cardápio digital", "Pedidos ilimitados", "Pagamento via Pix"] },
  { nome: "Profissional", preco: "R$ 149", destaque: true, itens: ["Tudo do Essencial", "Pix e cartão", "Relatórios completos"] },
  { nome: "Rede", preco: "Sob consulta", destaque: false, itens: ["Múltiplas lojas", "Gestão centralizada", "Suporte prioritário"] },
];

const faq: Array<[string, string]> = [
  ["A MesaViva cobra comissão por pedido?", "Não. Você paga uma mensalidade previsível e não divide cada venda com a MesaViva."],
  ["Preciso ter um site?", "Não. Você recebe um link próprio para divulgar no Instagram, WhatsApp ou onde preferir."],
  ["Funciona para retirada presencial?", "Sim. A experiência foi pensada para o cliente pedir antes e retirar no seu balcão."],
  ["Posso alterar meu cardápio?", "Sim. Produtos, preços, fotos e disponibilidade ficam sob seu controle."],
];

const rotulo = "text-[0.72rem] font-extrabold tracking-wide text-orange uppercase";
const titulo = "font-display font-bold leading-[1.05]";

function CelularCliente({ nomeLoja, foto, foto2 }: { nomeLoja: string; foto: string | null; foto2: string | null }) {
  return (
    <div className="mx-auto w-[248px] overflow-hidden rounded-[2rem] border-[7px] border-dark bg-bg shadow-2xl">
      <div className="relative aspect-[4/3] w-full bg-bege">
        {foto && <Image src={foto} alt="Prato do cardápio digital" fill sizes="248px" className="object-cover" priority />}
      </div>
      <div className="p-4">
        <p className="text-[0.7rem] font-bold text-orange uppercase">{nomeLoja}</p>
        <h3 className="mt-1 font-display text-[1.35rem] font-bold">Feito na hora.</h3>
        <p className="mt-1 text-[0.72rem] text-ink-soft">Aberto agora · retirada no local</p>
        <div className="mt-4 overflow-hidden rounded-lg border border-line bg-card">
          <div className="relative h-24 w-full bg-bege">
            {foto2 && <Image src={foto2} alt="" fill sizes="248px" className="object-cover" />}
          </div>
          <div className="p-3">
            <p className="text-[0.85rem] font-bold">Mais pedidos</p>
            <p className="mt-1 text-[0.85rem] font-extrabold">R$ 24,90</p>
          </div>
        </div>
        <div className="mt-3 flex h-11 items-center justify-between rounded-lg bg-orange px-3 text-[0.72rem] font-bold text-white">
          <span>2 itens · R$ 58,20</span>
          <span>Ver carrinho</span>
        </div>
      </div>
    </div>
  );
}

function MockupPainel() {
  return (
    <div className="overflow-hidden rounded-xl border border-white/15 bg-bg text-dark shadow-2xl">
      <div className="flex h-10 items-center gap-2 border-b border-line px-4">
        <span className="h-2.5 w-2.5 rounded-full bg-red" />
        <span className="h-2.5 w-2.5 rounded-full bg-amber" />
        <span className="h-2.5 w-2.5 rounded-full bg-green" />
      </div>
      <div className="grid min-h-[300px] grid-cols-[72px_1fr]">
        <div className="bg-dark p-3">
          <span className="flex h-9 w-9 items-center justify-center rounded-md bg-orange text-white">
            <Utensils className="h-4 w-4" />
          </span>
        </div>
        <div className="p-5">
          <p className="text-[0.72rem] text-ink-soft">Visão geral</p>
          <h3 className="mt-1 text-[1.05rem] font-extrabold">Olá! Resumo de hoje</h3>
          <div className="mt-5 grid grid-cols-2 gap-3">
            {[
              ["Pedidos hoje", "86"],
              ["Receita", "R$ 4.284"],
            ].map(([label, valor]) => (
              <div key={label} className="rounded-md border border-line p-3">
                <p className="text-[0.62rem] text-ink-soft">{label}</p>
                <p className="mt-2 text-[1rem] font-extrabold">{valor}</p>
              </div>
            ))}
          </div>
          <div className="mt-4 flex h-32 items-end gap-2 rounded-md border border-line p-4">
            {[44, 63, 51, 76, 68, 92, 82].map((h, i) => (
              <span key={i} className="flex-1 rounded-t-sm bg-orange/25" style={{ height: `${h}%` }} />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

export function LandingPage({
  nomeLoja,
  fotoPrincipal,
  fotoSecundaria,
}: {
  nomeLoja: string;
  fotoPrincipal: string | null;
  fotoSecundaria: string | null;
}) {
  return (
    <div>
      <SiteHeader />
      <main>
        <section className="overflow-hidden border-b border-line pt-28">
          <div className="mx-auto grid max-w-6xl items-center gap-14 px-5 pb-20 sm:px-8 lg:grid-cols-[1.05fr_.95fr] lg:pt-10">
            <div>
              <p className={`mb-5 ${rotulo}`}>Seu restaurante, direto no celular do cliente</p>
              <h1 className={`${titulo} text-[3rem] sm:text-[4rem] lg:text-[4.6rem]`}>
                Mais pedidos.
                <br />
                Menos complicação.
              </h1>
              <p className="mt-7 max-w-xl text-[1.1rem] leading-8 text-ink-soft">
                Cardápio digital, pedidos com Pix e cartão e retirada presencial em uma experiência com a cara da sua loja.
              </p>
              <div className="mt-9 flex flex-col gap-3 sm:flex-row">
                <Link
                  href="/mesaviva#planos"
                  className="flex h-14 items-center justify-center gap-2 rounded-lg bg-orange px-7 text-[1rem] font-bold text-white no-underline active:bg-orange-deep"
                >
                  Começar agora <ArrowRight className="h-4 w-4" />
                </Link>
                <Link
                  href="/mesaviva/entrar"
                  className="flex h-14 items-center justify-center rounded-lg border border-line bg-card px-7 text-[1rem] font-bold text-dark no-underline"
                >
                  Já sou cliente
                </Link>
              </div>
              <p className="mt-8 flex items-center gap-2 text-[0.88rem] font-semibold text-ink-soft">
                <Check className="h-4 w-4 text-green" />
                Sem comissão por pedido
              </p>
            </div>
            <div className="relative min-h-[480px]">
              <div className="absolute inset-x-4 top-10 bottom-0 overflow-hidden rounded-xl bg-dark">
                {fotoPrincipal && (
                  <Image src={fotoPrincipal} alt="" fill sizes="(max-width: 1024px) 100vw, 480px" className="object-cover opacity-45" />
                )}
              </div>
              <div className="absolute inset-x-0 bottom-0">
                <CelularCliente nomeLoja={nomeLoja} foto={fotoPrincipal} foto2={fotoSecundaria} />
              </div>
            </div>
          </div>
        </section>

        <section className="border-b border-line py-24">
          <div className="mx-auto max-w-6xl px-5 sm:px-8">
            <p className={rotulo}>Do cadastro ao primeiro pedido</p>
            <h2 className={`${titulo} mt-3 max-w-2xl text-[2.4rem] sm:text-[3rem]`}>Sua loja online em três passos.</h2>
            <div className="mt-14 grid gap-px overflow-hidden rounded-xl border border-line bg-line md:grid-cols-3">
              {passos.map(({ icon: Icon, n, titulo: t, texto }) => (
                <article key={n} className="bg-bg p-8">
                  <div className="flex items-center justify-between">
                    <Icon className="h-6 w-6 text-orange" />
                    <span className="text-[0.85rem] font-extrabold text-ink-soft">{n}</span>
                  </div>
                  <h3 className="mt-12 text-[1.2rem] font-extrabold">{t}</h3>
                  <p className="mt-3 leading-7 text-ink-soft">{texto}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section className="bg-dark py-24 text-white">
          <div className="mx-auto grid max-w-6xl items-center gap-16 px-5 sm:px-8 lg:grid-cols-2">
            <div>
              <p className={rotulo}>Tudo no mesmo fluxo</p>
              <h2 className={`${titulo} mt-3 text-[2.4rem] sm:text-[3rem]`}>Uma operação simples para vender melhor.</h2>
              <div className="mt-10 grid gap-7 sm:grid-cols-2">
                {features.map(({ icon: Icon, title, text }) => (
                  <div key={title}>
                    <Icon className="h-6 w-6 text-orange" />
                    <h3 className="mt-4 font-extrabold">{title}</h3>
                    <p className="mt-2 text-[0.88rem] leading-6 text-white/65">{text}</p>
                  </div>
                ))}
              </div>
            </div>
            <MockupPainel />
          </div>
        </section>

        <section id="planos" className="scroll-mt-24 py-24">
          <div className="mx-auto max-w-6xl px-5 sm:px-8">
            <div className="text-center">
              <p className={rotulo}>Planos simples</p>
              <h2 className={`${titulo} mt-3 text-[2.4rem] sm:text-[3rem]`}>Escolha o ritmo da sua operação.</h2>
              <p className="mt-5 text-ink-soft">Sem comissão sobre os pedidos.</p>
            </div>
            <div className="mx-auto mt-14 grid max-w-5xl gap-5 lg:grid-cols-3">
              {planos.map((plano) => (
                <article
                  key={plano.nome}
                  className={`rounded-xl border p-7 ${plano.destaque ? "border-orange bg-[#f6ecea]" : "border-line bg-card"}`}
                >
                  <p className="font-extrabold">{plano.nome}</p>
                  <p className="mt-6 font-display text-[2rem] font-bold">{plano.preco}</p>
                  <div className="my-7 h-px bg-line" />
                  <ul className="space-y-3">
                    {plano.itens.map((item) => (
                      <li key={item} className="flex items-center gap-2 text-[0.9rem]">
                        <Check className="h-4 w-4 text-green" />
                        {item}
                      </li>
                    ))}
                  </ul>
                  <span
                    className={`mt-8 flex h-12 w-full items-center justify-center rounded-lg text-[0.95rem] font-bold ${
                      plano.destaque ? "bg-orange text-white" : "border border-line text-dark"
                    }`}
                  >
                    Em breve
                  </span>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section className="border-y border-line bg-bege/50 py-24">
          <div className="mx-auto grid max-w-6xl gap-12 px-5 sm:px-8 lg:grid-cols-[.7fr_1.3fr]">
            <div>
              <p className={rotulo}>Dúvidas frequentes</p>
              <h2 className={`${titulo} mt-3 text-[2.4rem]`}>Antes de começar.</h2>
            </div>
            <div className="divide-y divide-line border-y border-line">
              {faq.map(([pergunta, resposta]) => (
                <details key={pergunta} className="group py-5">
                  <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-5 font-extrabold">
                    {pergunta}
                    <span className="text-orange transition-transform group-open:rotate-45">+</span>
                  </summary>
                  <p className="max-w-2xl pr-10 pb-2 leading-7 text-ink-soft">{resposta}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        <section className="py-24">
          <div className="mx-auto max-w-4xl px-5 text-center">
            <CreditCard className="mx-auto h-8 w-8 text-orange" />
            <h2 className={`${titulo} mt-6 text-[2.4rem] sm:text-[3rem]`}>Seu próximo pedido pode começar com um link.</h2>
            <p className="mt-5 text-[1.1rem] text-ink-soft">
              Crie sua loja, publique seu cardápio e ofereça uma retirada mais rápida.
            </p>
            <Link
              href="/mesaviva#planos"
              className="mt-8 inline-flex h-14 items-center gap-2 rounded-lg bg-orange px-8 text-[1rem] font-bold text-white no-underline active:bg-orange-deep"
            >
              Assinar agora <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </section>
      </main>

      <footer className="bg-dark text-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-5 py-10 sm:px-8">
          <Wordmark claro />
          <p className="text-[0.75rem] text-white/55">© 2026 MesaViva</p>
        </div>
      </footer>
    </div>
  );
}
