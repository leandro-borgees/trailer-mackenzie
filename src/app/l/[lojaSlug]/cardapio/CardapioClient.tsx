"use client";

import { useEffect, useMemo, useRef, useState, type MouseEvent } from "react";
import Image from "next/image";
import Link from "next/link";
import { LojaShell } from "@/components/ui/LojaShell";
import { BottomNav } from "@/components/ui/BottomNav";
import { CarrinhoFlutuante } from "@/components/ui/CarrinhoFlutuante";
import { FeitoComMesaViva, MarcaLoja } from "@/components/cliente/Marca";
import { LinhaItem, chaveDaLinha } from "@/components/cliente/LinhaItem";
import { Quantidade } from "@/components/cliente/Quantidade";
import { botaoPrincipal, botaoSecundario, cartao } from "@/components/cliente/botoes";
import { VEIO_DO_CARDAPIO } from "@/components/cliente/volta";
import { IconSearch, IconUser } from "@/components/icons";
import { useCarrinho } from "@/lib/cart/cart-context";
import { useLoja } from "@/lib/loja/loja-context";
import { formatMoney } from "@/lib/format";
import { cn } from "@/lib/cn";
import type { Produto } from "@/lib/types";
import { ProdutoDetalhe } from "../produto/[id]/ProdutoDetalhe";

const ORDEM_CATEGORIAS = ["Promoções", "Pratos", "Espetinhos", "Lanches", "Porções", "Bebidas", "Sobremesas"];
const OUTROS = "Outros";

const semAcento = (t: string) => t.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
const comportamento = (): ScrollBehavior => (window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth");

interface CardapioClientProps {
  produtos: Produto[];
  nome: string | null;
  aberta: boolean;
  proximoHorario?: string | null;
  tempoPreparo: number;
  enderecoResumo?: string | null;
  telefone?: string | null;
  comEntrega?: boolean;
  recebePagamento?: boolean;
}

export function CardapioClient({
  produtos,
  nome,
  aberta,
  proximoHorario,
  tempoPreparo,
  enderecoResumo,
  telefone,
  comEntrega,
  recebePagamento = true,
}: CardapioClientProps) {
  const [busca, setBusca] = useState("");
  const [atual, setAtual] = useState(0);
  const [infoAberta, setInfoAberta] = useState(false);
  const [emJanela, setEmJanela] = useState<Produto | null>(null);
  const chipsRef = useRef<HTMLDivElement>(null);
  const { href, loja } = useLoja();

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
      const limite = window.innerWidth >= 1024 ? 180 : 150;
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
    if (barra && chip) barra.scrollTo({ left: chip.offsetLeft - 16, behavior: comportamento() });
  }, [atual]);

  function irPara(i: number) {
    document.getElementById(`secao-${i}`)?.scrollIntoView({ behavior: comportamento() });
  }

  // no computador o produto abre em janela; no celular, na própria página
  function abrir(produto: Produto, e: MouseEvent) {
    if (e.metaKey || e.ctrlKey || e.shiftKey) return;
    if (window.matchMedia("(min-width: 1024px)").matches) {
      e.preventDefault();
      setEmJanela(produto);
    } else {
      sessionStorage.setItem(VEIO_DO_CARDAPIO, "1");
    }
  }

  const situacao = (
    <p className="flex flex-wrap items-center gap-x-2 text-[0.8rem] text-ink-soft">
      <span className={cn("font-extrabold", aberta ? "text-sit-pronto" : "text-sit-erro")}>
        <span aria-hidden>● </span>
        {aberta ? "Aberto" : "Fechado"}
      </span>
      {aberta && <span>~{tempoPreparo} min</span>}
      <span>{comEntrega ? "Retirada ou entrega" : "Retirada no local"}</span>
    </p>
  );
  const temInfo = !!(enderecoResumo || telefone || proximoHorario);

  return (
    <LojaShell>
      <span aria-hidden className="block h-1.5 bg-loja" />
      <header className="border-b border-line bg-card">
        <div className="mx-auto flex max-w-[640px] items-center gap-3 px-4 py-3.5 lg:max-w-[1200px] lg:px-6">
          <MarcaLoja nome={loja.nome} className="h-12 w-12 text-[0.95rem] lg:hidden" />
          <div className="min-w-0 flex-1">
            <h1 className="truncate font-display text-[1.25rem] leading-tight lg:sr-only">{loja.nome}</h1>
            {situacao}
            {enderecoResumo && <p className="hidden text-[0.8rem] text-ink-soft lg:block">{enderecoResumo}</p>}
          </div>
          {temInfo && (
            <button
              type="button"
              onClick={() => setInfoAberta((v) => !v)}
              aria-expanded={infoAberta}
              aria-label="Informações da loja"
              className="flex h-11 w-11 flex-none items-center justify-center rounded-full border border-line font-extrabold"
            >
              i
            </button>
          )}
          <Link
            href={nome ? href("/perfil") : `/login?loja=${loja.slug}`}
            aria-label={nome ? "Perfil" : "Entrar"}
            className="flex h-11 w-11 flex-none items-center justify-center rounded-full border border-line text-dark lg:hidden"
          >
            <IconUser className="h-5 w-5" />
          </Link>
        </div>
        {infoAberta && (
          <div className="mx-auto max-w-[640px] space-y-1 border-t border-line px-4 py-3 text-[0.85rem] lg:max-w-[1200px] lg:px-6">
            {enderecoResumo && <p>{enderecoResumo}</p>}
            {proximoHorario && <p className="font-bold">{proximoHorario}</p>}
            {telefone && (
              <a href={`tel:${telefone.replace(/\D/g, "")}`} className="inline-block py-1 font-extrabold text-acao">
                Ligar: {telefone}
              </a>
            )}
          </div>
        )}
      </header>

      {!aberta && (
        <p role="status" className="bg-sit-erro-suave px-4 py-3 text-center text-[0.85rem] font-bold text-sit-erro">
          Estamos fechados agora. Dá pra ver o cardápio. {proximoHorario}
        </p>
      )}
      {!recebePagamento && (
        <p role="status" className="border-b border-line bg-card px-4 py-3 text-center text-[0.85rem] font-bold">
          Esta loja ainda não está recebendo pedidos pelo site. Você pode ver o cardápio à vontade.
        </p>
      )}

      <div className="mx-auto max-w-[640px] pb-40 lg:grid lg:max-w-[1200px] lg:grid-cols-[180px_minmax(0,1fr)_320px] lg:items-start lg:gap-6 lg:px-6 lg:pb-10">
        <nav aria-label="Categorias" className="sticky top-20 mt-4 hidden max-h-[calc(100dvh-6rem)] overflow-y-auto p-1 lg:block">
          {secoes.map((s, i) => (
            <button
              key={s.categoria}
              type="button"
              onClick={() => irPara(i)}
              aria-current={atual === i}
              className={cn(
                "mb-1 flex min-h-11 w-full items-center rounded-full px-4 text-left text-[0.9rem] font-bold",
                atual === i ? "bg-grafite text-white" : "hover:bg-bege",
              )}
            >
              {s.categoria}
            </button>
          ))}
        </nav>

        <div className="min-w-0">
          <div className="sticky top-0 z-20 bg-bg py-3 lg:top-16">
            <div className="relative px-4 lg:px-0">
              <IconSearch className="pointer-events-none absolute top-1/2 left-8 h-[18px] w-[18px] -translate-y-1/2 text-ink-soft lg:left-4" />
              <input
                type="search"
                aria-label="Buscar no cardápio"
                placeholder="Buscar no cardápio"
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
                className="h-11 w-full rounded-full border border-campo bg-card pr-4 pl-11 text-base placeholder:text-ink-soft"
              />
            </div>
            <div ref={chipsRef} className="relative mt-2.5 flex gap-2 overflow-x-auto px-4 [scrollbar-width:none] lg:hidden">
              {secoes.map((s, i) => (
                <button
                  key={s.categoria}
                  type="button"
                  onClick={() => irPara(i)}
                  aria-current={atual === i}
                  className={cn(
                    "h-11 flex-none rounded-full border px-4 text-[0.85rem] font-extrabold whitespace-nowrap",
                    atual === i ? "border-grafite bg-grafite text-white" : "border-line bg-card",
                  )}
                >
                  {s.categoria}
                </button>
              ))}
            </div>
          </div>

          <div className="px-4 lg:px-0">
            {secoes.map((s, i) => (
              <section key={s.categoria} id={`secao-${i}`} className="scroll-mt-32 pt-3 lg:scroll-mt-36">
                <h2 className="mb-3 font-display text-[1.25rem]">{s.categoria}</h2>
                <div className="grid gap-3 xl:grid-cols-2">
                  {s.itens.map((p, j) => (
                    <ProdutoCard key={p.id} produto={p} aberta={aberta} prioridade={i === 0 && j === 0} onAbrir={abrir} />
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
          <FeitoComMesaViva className="pt-10" />
        </div>

        <CarrinhoLateral aberta={aberta} />
      </div>

      <CarrinhoFlutuante />
      <BottomNav />

      {emJanela && <JanelaProduto produto={emJanela} aberta={aberta} onFechar={() => setEmJanela(null)} />}
    </LojaShell>
  );
}

function CarrinhoLateral({ aberta }: { aberta: boolean }) {
  const { itens, total } = useCarrinho();
  const { href } = useLoja();
  return (
    <aside aria-label="Seu carrinho" className={cn(cartao, "sticky top-20 mt-3 hidden max-h-[calc(100dvh-6rem)] flex-col lg:flex")}>
      <h2 className="border-b border-line px-4 py-3 font-display text-[1.1rem]">Seu carrinho</h2>
      {itens.length === 0 ? (
        <p className="px-4 py-8 text-center text-[0.85rem] text-ink-soft">Os itens que você escolher aparecem aqui.</p>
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
              <Link href={href("/pagamento")} className={cn(botaoPrincipal, "w-full")}>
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

function JanelaProduto({ produto, aberta, onFechar }: { produto: Produto; aberta: boolean; onFechar: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const janela = ref.current;
    janela?.showModal();
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = "";
      janela?.close();
    };
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={produto.nome}
      onCancel={(e) => {
        e.preventDefault();
        onFechar();
      }}
      onClick={(e) => e.target === e.currentTarget && onFechar()}
      className={cn(
        "m-auto max-h-[85dvh] w-[calc(100%-3rem)] overflow-hidden rounded-mv bg-card p-0 text-dark backdrop:bg-black/50",
        produto.imagem_url ? "max-w-[900px]" : "max-w-[520px]",
      )}
    >
      <div className="relative flex max-h-[85dvh] flex-col">
        <button
          type="button"
          onClick={onFechar}
          aria-label="Fechar"
          className="absolute top-3 right-3 z-10 flex h-11 w-11 items-center justify-center rounded-full border border-line bg-card text-xl"
        >
          ×
        </button>
        <ProdutoDetalhe produto={produto} aberta={aberta} emJanela onAdicionado={onFechar} />
      </div>
    </dialog>
  );
}

function ProdutoCard({
  produto: p,
  aberta,
  prioridade,
  onAbrir,
}: {
  produto: Produto;
  aberta: boolean;
  prioridade: boolean;
  onAbrir: (p: Produto, e: MouseEvent) => void;
}) {
  const { itens, adicionarItem, decrementarItem } = useCarrinho();
  const { href } = useLoja();
  // tamanho ou complemento obrigatório: precisa abrir o produto pra escolher.
  const temTamanhos = p.tamanhos.length > 0;
  const precisaEscolher = temTamanhos || (p.grupos ?? []).some((g) => g.minimo > 0 && g.opcoes.length > 0);
  const quantidade = itens.find((i) => i.produto.id === p.id && !i.tamanho && i.observacoes === "" && i.opcoes.length === 0)?.quantidade ?? 0;
  const precoExibido = temTamanhos ? Math.min(...p.tamanhos.map((t) => t.preco)) : p.preco;
  const precoCheio = temTamanhos ? Math.min(...p.tamanhos.map((t) => t.preco_original ?? t.preco)) : (p.preco_original ?? p.preco);
  const podePedir = aberta && p.disponivel_hoje;
  const mais = "relative z-10 flex h-11 w-11 flex-none items-center justify-center rounded-full bg-acao text-[1.35rem] leading-none font-extrabold text-white active:bg-acao-press";

  const controle = !podePedir ? null : precisaEscolher ? (
    <Link href={href(`/produto/${p.id}`)} onClick={(e) => onAbrir(p, e)} aria-label={`Escolher opções de ${p.nome}`} className={cn(mais, "no-underline")}>
      +
    </Link>
  ) : quantidade === 0 ? (
    <button type="button" aria-label={`Adicionar ${p.nome}`} onClick={() => adicionarItem(p, null, 1, "")} className={mais}>
      +
    </button>
  ) : (
    <Quantidade
      className="relative z-10 shadow-sm"
      lixeira
      valor={quantidade}
      nome={p.nome}
      onMenos={() => decrementarItem(p.id, null, "")}
      onMais={() => adicionarItem(p, null, 1, "")}
    />
  );

  return (
    <article className={cn(cartao, "relative flex min-h-28 gap-3 p-3", !p.disponivel_hoje && "bg-bege")}>
      <div className="flex min-w-0 flex-1 flex-col">
        <h3 className="text-[1rem] leading-snug font-extrabold">
          {/* o cartão inteiro abre o produto */}
          <Link href={href(`/produto/${p.id}`)} onClick={(e) => onAbrir(p, e)} className="text-dark no-underline after:absolute after:inset-0">
            {p.nome}
          </Link>
        </h3>
        {p.descricao && <p className="mt-1 line-clamp-2 text-[0.82rem] leading-snug text-ink-soft">{p.descricao}</p>}
        <p className="mt-auto flex flex-wrap items-center gap-x-1.5 pt-2 text-[1rem] font-extrabold">
          {temTamanhos && <span className="text-[0.75rem] font-medium text-ink-soft">a partir de</span>}
          {p.desconto_percentual && <span className="text-[0.8rem] font-medium text-ink-soft line-through">{formatMoney(precoCheio)}</span>}
          {formatMoney(precoExibido)}
          {p.desconto_percentual && (
            <span className="rounded-md bg-lilas px-1.5 py-0.5 text-[0.7rem] text-lilas-texto">-{Math.round(p.desconto_percentual)}%</span>
          )}
          {!p.disponivel_hoje && <span className="text-[0.75rem] text-red">Indisponível hoje</span>}
        </p>
      </div>
      {p.imagem_url ? (
        <div className="flex flex-none flex-col items-end">
          <div className="relative h-24 w-24 overflow-hidden rounded-[10px] bg-bege">
            <Image src={p.imagem_url} alt="" fill priority={prioridade} sizes="96px" className="object-cover" />
          </div>
          {controle && <div className="-mt-6 -mr-1">{controle}</div>}
        </div>
      ) : (
        controle && <div className="flex flex-none items-end">{controle}</div>
      )}
    </article>
  );
}
