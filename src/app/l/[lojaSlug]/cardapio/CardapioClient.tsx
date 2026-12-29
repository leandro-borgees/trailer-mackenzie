"use client";

import { useEffect, useMemo, useRef, useState, type MouseEvent } from "react";
import Image from "next/image";
import { Utensils } from "lucide-react";
import Link from "next/link";
import { voarParaCarrinho } from "@/components/app/voarParaCarrinho";
import { comFotoCompartilhada } from "@/components/app/comFotoCompartilhada";
import { LojaShell } from "@/components/ui/LojaShell";
import { CarrinhoFlutuante } from "@/components/ui/CarrinhoFlutuante";
import { FeitoComTeiFood } from "@/components/cliente/Marca";
import { ChannelLogo } from "@/components/admin/teifood/origem-badge";
import { LinhaItem, chaveDaLinha } from "@/components/cliente/LinhaItem";
import { Quantidade } from "@/components/cliente/Quantidade";
import { botaoPrincipal, botaoSecundario, cartao } from "@/components/cliente/botoes";
import { IconSearch } from "@/components/icons";
import { useCarrinho } from "@/lib/cart/cart-context";
import { useLoja } from "@/lib/loja/loja-context";
import { formatMoney } from "@/lib/format";
import { CuponsVitrine } from "@/components/cliente/CuponsVitrine";
import { marcarRolagem } from "@/lib/rolagem";
import { cn } from "@/lib/cn";
import type { Produto } from "@/lib/types";
import { JanelaProduto } from "@/components/cliente/JanelaProduto";
import { useIndicador } from "@/components/app/useIndicador";

const ORDEM_CATEGORIAS = ["Promoções", "Pratos", "Espetinhos", "Lanches", "Porções", "Bebidas", "Sobremesas"];
const OUTROS = "Outros";

const semAcento = (t: string) => t.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
const comportamento = (): ScrollBehavior => (window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth");

import { NotasDaLoja } from "@/components/cliente/NotasDaLoja";
import { TaxaPorCep } from "@/components/cliente/TaxaPorCep";
import { linkWhatsapp } from "@/lib/loja/whatsapp-link";
import type { MidiaLoja } from "@/lib/loja/midia";
import { CartaoFidelidade } from "@/components/cliente/CartaoFidelidade";
import type { Progresso } from "@/lib/fidelidade/progresso";
import type { ResumoAvaliacoes } from "@/lib/avaliacoes/tipos";

interface CardapioClientProps {
  avaliacoes?: ResumoAvaliacoes | null;
  produtos: Produto[];
  nome: string | null;
  aberta: boolean;
  /** loja fechada ainda aceita pedido agendado */
  agenda?: boolean;
  proximoHorario?: string | null;
  tempoPreparo: number;
  enderecoResumo?: string | null;
  telefone?: string | null;
  /** null = a loja não entrega */
  entrega?: { taxa: string | null; minimo: string; acrescimoMin: number } | null;
  midia?: MidiaLoja | null;
  fidelidade?: Progresso | null;
  recebePagamento?: boolean;
}

export function CardapioClient({
  produtos,
  aberta,
  agenda = false,
  proximoHorario,
  tempoPreparo,
  enderecoResumo,
  avaliacoes,
  telefone,
  entrega,
  midia,
  fidelidade,
  recebePagamento = true,
}: CardapioClientProps) {
  const [busca, setBusca] = useState("");
  const [atual, setAtual] = useState(0);
  const [infoAberta, setInfoAberta] = useState(false);
  const [emJanela, setEmJanela] = useState<Produto | null>(null);
  const chipsRef = useRef<HTMLDivElement>(null);
  const { loja } = useLoja();
  const [capaQuebrou, setCapaQuebrou] = useState(false);

  // loja sem nenhuma foto fica só com texto: repetir o mesmo desenho em tudo não ajuda
  const comFotos = produtos.some((p) => p.imagem_url);

  const secoes = useMemo(() => {
    const termo = semAcento(busca.trim());
    const filtrados = termo ? produtos.filter((p) => semAcento(`${p.nome} ${p.descricao ?? ""}`).includes(termo)) : produtos;
    const presentes = [...new Set(filtrados.map((p) => p.categoria || OUTROS))];
    const ordem = [...ORDEM_CATEGORIAS.filter((c) => presentes.includes(c)), ...presentes.filter((c) => !ORDEM_CATEGORIAS.includes(c))];
    return ordem.map((categoria) => ({ categoria, itens: filtrados.filter((p) => (p.categoria || OUTROS) === categoria) }));
  }, [produtos, busca]);

  // marca a categoria que está na tela
  useEffect(() => {
    function medir() {
      const limite = window.innerWidth >= 1024 ? 200 : 130;
      let indice = 0;
      secoes.forEach((_, i) => {
        const topo = document.getElementById(`secao-${i}`)?.getBoundingClientRect().top;
        if (topo != null && topo <= limite) indice = i;
      });
      const noFim = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2;
      setAtual(noFim && window.scrollY > 0 ? Math.max(0, secoes.length - 1) : indice);
    }
    medir();
    window.addEventListener("scroll", medir, { passive: true });
    return () => window.removeEventListener("scroll", medir);
  }, [secoes]);

  useEffect(() => {
    const barra = chipsRef.current;
    const chip = barra?.children[atual] as HTMLElement | undefined;
    if (barra && chip) barra.scrollTo({ left: chip.offsetLeft - barra.offsetLeft - 16, behavior: comportamento() });
  }, [atual]);

  useIndicador(chipsRef, secoes.map((s) => s.categoria).join("|") + atual);

  function irPara(i: number) {
    document.getElementById(`secao-${i}`)?.scrollIntoView({ behavior: comportamento() });
  }

  // no computador o produto abre em janela; no celular, na própria página
  // abre por cima, sem esperar o servidor: janela no computador, folha que sobe no celular
  function abrir(produto: Produto, e: MouseEvent) {
    if (e.metaKey || e.ctrlKey || e.shiftKey) return;
    e.preventDefault();
    fotoDoCartao.current = (e.currentTarget as Element).closest("article")?.querySelector<HTMLElement>(".mv-foto-cartao") ?? null;
    comFotoCompartilhada(fotoDoCartao.current, () => setEmJanela(produto), fotoDaFolha);
  }
  const fotoDoCartao = useRef<HTMLElement | null>(null);
  const fotoDaFolha = () => document.querySelector<HTMLElement>("dialog .mv-foto-folha");
  // quem só olhou vê a foto voltar pro cartão; quem adicionou vê a folha descer e a foto voar
  function fecharProduto(adicionou?: boolean) {
    comFotoCompartilhada(adicionou ? null : fotoDaFolha(), () => setEmJanela(null), () => fotoDoCartao.current);
  }

  const whatsapp = linkWhatsapp(telefone, `Olá! Vim pelo cardápio de ${loja.nome}.`);
  const temInfo = !!(enderecoResumo || telefone || proximoHorario);
  // sem capa enviada, a foto de um produto faz as vezes dela no computador
  const fotoLateral = midia?.capa ? null : produtos.find((p) => p.imagem_url)?.imagem_url;
  const destaque = midia?.capa ?? fotoLateral;
  const comCapa = !!destaque && !capaQuebrou;

  return (
    <LojaShell>
      <span aria-hidden className="block h-1 bg-loja" />
      <div className="mx-auto max-w-[720px] px-4 pt-4 lg:max-w-[1120px] lg:px-6 lg:pt-6">
        {midia?.capa && !capaQuebrou && (
          <div className="relative mb-2 aspect-[16/6] w-full overflow-hidden rounded-[14px] bg-bege max-md:hidden md:aspect-[16/5]">
            <Image src={midia.capa} alt="" fill priority sizes="(min-width: 1024px) 1072px, 100vw" className="object-cover" onError={() => setCapaQuebrou(true)} />
          </div>
        )}
        {/* no celular a primeira coisa que se vê é comida; nome e situação vão por cima, sem empurrar o cardápio */}
        {comCapa && (
          <div className="mv-capa relative aspect-[16/8] w-full overflow-hidden rounded-t-[20px] bg-navy md:hidden">
            <Image src={destaque} alt="" fill priority sizes="100vw" className="object-cover" onError={() => setCapaQuebrou(true)} />
            <span aria-hidden className="absolute inset-0 bg-linear-to-t from-black/80 via-black/25 to-transparent" />
            <div className="absolute inset-x-0 bottom-0 flex items-end gap-2 p-3 text-white">
              <p aria-hidden className="min-w-0 flex-1 font-display text-[1.35rem] leading-tight break-words">{loja.nome}</p>
              <span className={cn("flex-none rounded-md px-2.5 py-1 text-[0.75rem] font-extrabold", aberta ? "bg-sit-pronto" : "bg-sit-erro")}>
                {aberta ? "Aberto" : "Fechado"}
              </span>
            </div>
          </div>
        )}
        <header className={cn("mv-cascata flex items-center gap-4 rounded-[14px] border border-line bg-card p-4 text-navy max-md:p-3 md:p-8", comCapa && "max-md:rounded-t-none max-md:border-t-0", fotoLateral && !capaQuebrou && "md:items-stretch md:gap-0 md:overflow-hidden md:p-0")}>
          <div className={cn("min-w-0 flex-1", fotoLateral && !capaQuebrou && "md:p-8")}>
            {midia?.logo && (
              <div className="relative mb-3 size-16 overflow-hidden rounded-full border border-line bg-card max-md:float-right max-md:mb-1 max-md:ml-2 max-md:size-11 md:size-20">
                <Image src={midia.logo} alt="" fill sizes="80px" className="object-cover" />
              </div>
            )}
            <h1 className={cn("font-display text-[1.25rem] leading-[1.15] break-words md:text-[2.4rem]", comCapa && "max-md:sr-only")}>{loja.nome}</h1>
            {/* no celular o endereço fica em "Informações da loja", para o primeiro produto caber na tela */}
            {enderecoResumo && <p className="mt-2 text-[0.9rem] text-ink-soft max-md:hidden">{enderecoResumo}</p>}
            <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[0.85rem] md:mt-3 md:gap-y-2">
              <span
                className={cn(
                  "rounded-md px-2.5 py-1 text-[0.75rem] font-extrabold",
                  comCapa && "max-md:sr-only",
                  aberta ? "bg-sit-pronto text-white" : "bg-sit-erro text-white",
                )}
              >
                <span aria-hidden>● </span>
                {aberta ? "Aberto" : "Fechado"}
              </span>
              {aberta && <span>Retirada em ~{tempoPreparo} min</span>}
              <span className={entrega ? "max-md:hidden" : undefined}>{entrega ? "Retirada ou entrega" : "Retirada no local"}</span>
            </p>
            {entrega && (
              <p className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-[0.85rem] tabular-nums md:mt-2">
                {entrega.taxa && <span>{entrega.taxa}</span>}
                {aberta && <span>Chega em ~{tempoPreparo + entrega.acrescimoMin} min</span>}
                <span>{entrega.minimo}</span>
              </p>
            )}
            {avaliacoes && <NotasDaLoja resumo={avaliacoes} />}
            <div className="flex flex-wrap items-center gap-x-4">
              {temInfo && (
                <button type="button" onClick={() => setInfoAberta((v) => !v)} aria-expanded={infoAberta} className="flex min-h-11 items-center text-[0.85rem] font-extrabold text-navy underline underline-offset-4">
                  Informações da loja
                </button>
              )}
              {entrega && <TaxaPorCep lojaSlug={loja.slug} acrescimoMin={entrega.acrescimoMin} preparoMin={tempoPreparo} />}
            </div>
          </div>
          {fotoLateral && !capaQuebrou && (
            <div className="relative hidden min-h-[260px] w-[46%] flex-none overflow-hidden md:block">
              <Image src={fotoLateral} alt="" fill sizes="(min-width: 1024px) 500px, 46vw" className="object-cover" onError={() => setCapaQuebrou(true)} />
            </div>
          )}
        </header>
        {fidelidade && <CartaoFidelidade progresso={fidelidade} className="mt-2" />}
        {infoAberta && (
          <div className="mt-2 space-y-1 rounded-mv border border-line bg-card px-4 py-3 text-[0.85rem]">
            {enderecoResumo && <p>{enderecoResumo}</p>}
            {proximoHorario && <p className="font-bold">{proximoHorario}</p>}
            {telefone && (
              <a href={`tel:${telefone.replace(/\D/g, "")}`} className="inline-block py-1 font-extrabold text-acao">
                Ligar: {telefone}
              </a>
            )}
            {whatsapp && (
              <a href={whatsapp} target="_blank" rel="noreferrer" className="ml-4 inline-flex items-center gap-1.5 py-1 align-middle font-extrabold text-acao">
                <ChannelLogo origem="whatsapp" altura={18} />
                Chamar no WhatsApp
              </a>
            )}
          </div>
        )}
      </div>

      {!aberta && (
        <p role="status" className="mt-3 bg-sit-erro-suave px-4 py-3 text-center text-[0.85rem] font-bold text-sit-erro">
          Estamos fechados agora. {agenda ? "Você já pode agendar o seu pedido." : proximoHorario}
        </p>
      )}
      {!recebePagamento && (
        <p role="status" className="mt-3 border-y border-line bg-card px-4 py-3 text-center text-[0.85rem] font-bold">
          Esta loja ainda não está recebendo pedidos pelo TeiFood.
        </p>
      )}

      {recebePagamento && <CuponsVitrine lojaId={loja.id} />}

      <div className="mx-auto max-w-[720px] pb-40 lg:grid lg:max-w-[1120px] lg:grid-cols-[minmax(0,1fr)_300px] lg:items-start lg:gap-6 lg:px-6 lg:pb-10">
        <div className="min-w-0">
          <div className="sticky top-0 z-20 bg-bg pt-3 lg:top-[72px]">
            <div className="relative px-4 lg:px-0">
              <IconSearch className="pointer-events-none absolute top-1/2 left-7 h-[18px] w-[18px] -translate-y-1/2 text-ink-soft lg:left-3" />
              <input
                type="search"
                aria-label="Buscar no cardápio"
                placeholder="Buscar no cardápio"
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
                className="h-11 w-full rounded-lg border border-campo bg-card pr-4 pl-10 text-base placeholder:text-ink-soft"
              />
            </div>
            <nav aria-label="Categorias">
              <div
                ref={(el) => {
                  chipsRef.current = el;
                  return marcarRolagem(el);
                }}
                className="mv-rolagem-x mv-ind mv-ind-pilula relative mx-4 mt-2 flex gap-2 overflow-x-auto border-b border-line pb-2 [scrollbar-width:none] lg:mx-0">
                {secoes.map((s, i) => {
                  const rosto = s.itens.find((p) => p.imagem_url)?.imagem_url;
                  return (
                    <button
                      key={s.categoria}
                      type="button"
                      onClick={() => irPara(i)}
                      aria-current={atual === i}
                      className={cn(
                        "flex h-11 flex-none items-center gap-2 rounded-full border border-line pr-4 text-[0.9rem] font-bold whitespace-nowrap -outline-offset-2!",
                        rosto ? "pl-1.5" : "pl-4",
                        atual === i ? "bg-destaque-suave text-navy" : "text-ink-soft hover:text-dark",
                      )}
                    >
                      {rosto && (
                        <span className="relative size-8 overflow-hidden rounded-full bg-bege">
                          <Image src={rosto} alt="" fill sizes="32px" className="object-cover" />
                        </span>
                      )}
                      {s.categoria}
                    </button>
                  );
                })}
              </div>
            </nav>
          </div>

          <div className="px-4 lg:px-0">
            {secoes.map((s, i) => (
              <section key={s.categoria} id={`secao-${i}`} className="scroll-mt-28 pt-4 lg:scroll-mt-48">
                <h2 className="mb-3 font-display text-[1.25rem]">{s.categoria}</h2>
                <div className={cn("grid gap-2.5 md:grid-cols-3 md:gap-4", comFotos && "mv-duas grid-cols-2")}>
                  {s.itens.map((p, j) => (
                    <ProdutoCard key={p.id} ordem={j} produto={p} aberta={aberta || agenda} prioridade={i === 0 && j < 2} onAbrir={abrir} comFotos={comFotos} largo={s.itens.length === 1} />
                  ))}
                </div>
              </section>
            ))}
            {secoes.length === 0 && (
              <div className="py-14 text-center">
                <p className="font-display text-[1.25rem]">{busca ? "Nada encontrado" : "Cardápio vazio"}</p>
                <p className="mt-1 text-[0.9rem] text-ink-soft">
                  {busca ? `Não achamos nada para "${busca}".` : "A loja ainda não publicou itens."}
                </p>
                {busca && (
                  <button type="button" onClick={() => setBusca("")} className={cn(botaoSecundario, "mt-4")}>
                    Limpar busca
                  </button>
                )}
              </div>
            )}
          </div>
          <FeitoComTeiFood className="pt-10" />
        </div>

        <CarrinhoLateral aberta={aberta || agenda} />
      </div>

      <CarrinhoFlutuante />

      {emJanela && <JanelaProduto produto={emJanela} aberta={aberta || agenda} fotoVolta onFechar={fecharProduto} />}
    </LojaShell>
  );
}

function CarrinhoLateral({ aberta }: { aberta: boolean }) {
  const { itens, total } = useCarrinho();
  const { href } = useLoja();
  return (
    <aside aria-label="Seu carrinho" className={cn(cartao, "sticky top-[84px] mt-3 hidden max-h-[calc(100dvh-6rem)] flex-col lg:flex")}>
      <h2 className="border-b border-line px-4 py-3 font-display text-[1.1rem]">Seu carrinho</h2>
      {itens.length === 0 ? (
        <p className="px-4 py-8 text-center text-[0.85rem] text-ink-soft">Carrinho vazio</p>
      ) : (
        <>
          <ul className="min-h-0 flex-1 divide-y divide-line overflow-y-auto px-4">
            {itens.map((i) => (
              <LinhaItem key={chaveDaLinha(i)} item={i} />
            ))}
          </ul>
          <div className="border-t border-line p-4">
            <p className="mb-3 flex justify-between text-[1.05rem] font-extrabold">
              <span>Total</span>
              <span>{formatMoney(total)}</span>
            </p>
            {aberta ? (
              <Link href={href("/pagamento")} transitionTypes={["mv-frente"]} className={cn(botaoPrincipal, "w-full rounded-lg")}>
                Ir para pagamento
              </Link>
            ) : (
              <p className="text-center text-[0.85rem] font-bold text-sit-erro">A loja está fechada agora.</p>
            )}
          </div>
        </>
      )}
    </aside>
  );
}

function ProdutoCard({
  produto: p,
  aberta,
  prioridade,
  ordem,
  onAbrir,
  comFotos,
  largo,
}: {
  produto: Produto;
  aberta: boolean;
  prioridade: boolean;
  ordem: number;
  comFotos: boolean;
  largo: boolean;
  onAbrir: (p: Produto, e: MouseEvent) => void;
}) {
  const { itens, adicionarItem, decrementarItem } = useCarrinho();
  const { href } = useLoja();
  // o segundo toque de um duplo toque cai no "+" do contador que acabou de aparecer
  const primeiroEm = useRef(-Infinity);
  const [quebrou, setQuebrou] = useState(false);
  const foto = quebrou ? null : p.imagem_url;
  // tamanho ou complemento obrigatório: precisa abrir o produto pra escolher.
  const temTamanhos = p.tamanhos.length > 0;
  const precisaEscolher = temTamanhos || (p.grupos ?? []).some((g) => g.minimo > 0 && g.opcoes.length > 0);
  const quantidade = itens.find((i) => i.produto.id === p.id && !i.tamanho && i.observacoes === "" && i.opcoes.length === 0)?.quantidade ?? 0;
  const precoExibido = temTamanhos ? Math.min(...p.tamanhos.map((t) => t.preco)) : p.preco;
  const precoCheio = temTamanhos ? Math.min(...p.tamanhos.map((t) => t.preco_original ?? t.preco)) : (p.preco_original ?? p.preco);
  const podePedir = aberta && p.disponivel_hoje;
  const mais =
    "relative z-10 flex min-h-11 w-full items-center justify-center rounded-full bg-(--mv-aceitar) bg-(image:--mv-grad-aceitar) px-2 text-[0.85rem] font-extrabold text-navy no-underline transition-[filter,scale] hover:brightness-90 active:scale-[0.98]";

  const controle = !podePedir ? null : precisaEscolher ? (
    <Link href={href(`/produto/${p.id}`)} onClick={(e) => onAbrir(p, e)} aria-label={`Escolher opções de ${p.nome}`} className={mais}>
      + Adicionar
    </Link>
  ) : quantidade === 0 ? (
    <button type="button" aria-label={`Adicionar ${p.nome}`} onClick={(e) => {
        primeiroEm.current = e.timeStamp;
        adicionarItem(p, null, 1, "");
        voarParaCarrinho(e.currentTarget);
      }} className={mais}>
      + Adicionar
    </button>
  ) : (
    <Quantidade
      className="relative z-10 self-end md:self-center"
      lixeira
      valor={quantidade}
      nome={p.nome}
      onMenos={() => decrementarItem(p.id, null, "")}
      onMais={() => {
        if (performance.now() - primeiroEm.current > 500) adicionarItem(p, null, 1, "");
      }}
    />
  );

  const oferta = !!p.desconto_percentual && p.disponivel_hoje;
  return (
    <article
      style={{ animationDelay: `${Math.min(ordem, 5) * 45}ms` }}
      className={cn(cartao, "mv-cartao relative min-w-0 content-start gap-x-3 gap-y-1.5 p-3 shadow-(--mv-sombra) transition-[scale] active:scale-[0.98] md:flex md:flex-col md:gap-2", comFotos ? "flex flex-col rounded-2xl p-2.5 md:rounded-mv md:p-3" : "grid grid-cols-[minmax(0,1fr)_auto]", !p.disponivel_hoje && "bg-bege", oferta && "mv-oferta")}>
      {!foto && comFotos && (
        <div aria-hidden className="mv-sem-foto grid aspect-square w-full place-items-center rounded-xl bg-bege text-ink-soft md:aspect-[5/4] md:rounded-lg">
          <Utensils className="size-7 opacity-50" />
        </div>
      )}
      {foto && (
        <div className="mv-foto-cartao relative aspect-square w-full overflow-hidden rounded-xl bg-bege md:aspect-[5/4] md:rounded-lg">
          <Image src={foto} alt="" fill priority={prioridade} sizes={largo ? "(min-width: 768px) 260px, 100vw" : "(min-width: 768px) 260px, 50vw"} className="object-cover" onError={() => setQuebrou(true)} />
          {oferta && <span className="mv-selo-oferta">-{Math.round(p.desconto_percentual!)}%</span>}
        </div>
      )}
      <h3 className="col-start-1 text-[0.95rem] leading-snug font-extrabold break-words md:text-[0.95rem]">
        {/* o cartão inteiro abre o produto */}
        <Link href={href(`/produto/${p.id}`)} onClick={(e) => onAbrir(p, e)} className="text-dark no-underline after:absolute after:inset-0">
          {p.nome}
        </Link>
      </h3>
      {p.descricao && <p className="col-start-1 line-clamp-2 text-[0.8rem] leading-snug text-ink-soft">{p.descricao}</p>}
      <p className="col-start-1 mt-auto flex flex-wrap items-center gap-x-1.5 pt-1 text-[1rem] font-extrabold text-navy md:text-[1.1rem]">
        {temTamanhos && <span className="text-[0.75rem] font-medium text-ink-soft">a partir de</span>}
        {p.desconto_percentual && <span className="text-[0.8rem] font-medium text-ink-soft line-through">{formatMoney(precoCheio)}</span>}
        {formatMoney(precoExibido)}
        {/* sem foto na tela, o selo vai junto do preço */}
        {p.desconto_percentual && !(foto && oferta) && (
          <span className="rounded-md bg-mostarda px-1.5 py-0.5 text-xs text-navy">-{Math.round(p.desconto_percentual)}%</span>
        )}
        {oferta && p.frete_gratis_promocao && <span className="rounded-md bg-mostarda px-1.5 py-0.5 text-xs text-navy">Entrega grátis</span>}
        {!p.disponivel_hoje && <span className="text-[0.75rem] text-red">Indisponível hoje</span>}
      </p>
      {controle && <div className={cn("flex flex-col", !comFotos && "col-span-2 md:col-auto")}>{controle}</div>}
    </article>
  );
}
