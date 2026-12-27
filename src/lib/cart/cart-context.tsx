"use client";

import { descontarPagos } from "@/lib/cart/pix-pendente";
import { trocarLinha } from "@/lib/cart/trocar";
import { rastrear } from "@/lib/pixel";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import type { Produto } from "@/lib/types";

export interface TamanhoEscolhido {
  id: string;
  nome: string;
  preco: number;
}

/** Complemento escolhido (`preco` é unitário; `quantidade` pode ser maior que 1 quando o grupo permite). */
export interface OpcaoEscolhida {
  id: string;
  nome: string;
  preco: number;
  quantidade: number;
}

export interface ItemCarrinho {
  produto: Produto;
  tamanho: TamanhoEscolhido | null;
  quantidade: number;
  observacoes: string;
  // ausente em carrinho salvo antes dos complementos existirem: trate como [].
  opcoes: OpcaoEscolhida[];
}

interface CarrinhoContextValue {
  itens: ItemCarrinho[];
  adicionarItem: (
    produto: Produto,
    tamanho: TamanhoEscolhido | null,
    quantidade: number,
    observacoes: string,
    opcoes?: OpcaoEscolhida[],
  ) => void;
  removerItem: (produtoId: string, tamanhoNome: string | null, observacoes: string, opcoes?: OpcaoEscolhida[]) => void;
  decrementarItem: (produtoId: string, tamanhoNome: string | null, observacoes: string, opcoes?: OpcaoEscolhida[]) => void;
  limpar: () => void;
  /** grava a edição de uma linha (chave de antes da edição) */
  trocarItem: (chaveAntiga: string, novo: ItemCarrinho) => void;
  total: number;
  quantidadeTotal: number;
  /** o carrinho salvo no aparelho já foi lido */
  carregado: boolean;
  /** tira do carrinho as quantidades que um Pix já pagou */
  descontar: (pagos: Record<string, number>) => void;
  /** troca o carrinho inteiro (preços e disponibilidade conferidos no cardápio de agora) */
  substituir: (itens: ItemCarrinho[]) => void;
}

const CarrinhoContext = createContext<CarrinhoContextValue | null>(null);

function assinaturaOpcoes(opcoes: OpcaoEscolhida[] | undefined) {
  return (opcoes ?? [])
    .map((o) => `${o.id}x${o.quantidade}`)
    .sort()
    .join(",");
}

function chave(produtoId: string, tamanhoNome: string | null, observacoes: string, opcoes?: OpcaoEscolhida[]) {
  return `${produtoId}::${tamanhoNome ?? ""}::${observacoes.trim()}::${assinaturaOpcoes(opcoes)}`;
}

export const chaveDoItem = (i: ItemCarrinho) => chave(i.produto.id, i.tamanho?.nome ?? null, i.observacoes, i.opcoes);

/** Preço unitário da linha: tamanho (ou produto, já com promoção) + complementos. */
export function precoUnitarioItem(item: Pick<ItemCarrinho, "produto" | "tamanho" | "opcoes">): number {
  const base = item.tamanho?.preco ?? item.produto.preco;
  const extras = (item.opcoes ?? []).reduce((soma, o) => soma + o.preco * o.quantidade, 0);
  return base + extras;
}

export function CarrinhoProvider({ lojaId, children }: { lojaId: string; children: ReactNode }) {
  const storageKey = `trailler:carrinho:${lojaId}`;
  const [itens, setItens] = useState<ItemCarrinho[]>([]);
  const [carregado, setCarregado] = useState(false);

  useEffect(() => {
    try {
      const salvo = window.localStorage.getItem(storageKey);
      // eslint-disable-next-line react-hooks/set-state-in-effect -- carrega o carrinho salvo só depois da hidratação, de propósito (evita mismatch de SSR)
      if (salvo) setItens((JSON.parse(salvo) as ItemCarrinho[]).map((i) => ({ ...i, opcoes: i.opcoes ?? [] })));
    } catch {
      // localStorage indisponível (modo privado, etc.) — segue com carrinho vazio.
    }
    setCarregado(true);
  }, [storageKey]);

  useEffect(() => {
    if (!carregado) return;
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(itens));
    } catch {
      // idem — sem persistência nesse caso.
    }
  }, [itens, carregado, storageKey]);

  const limpar = useCallback(() => setItens([]), []);
  const descontar = useCallback((pagos: Record<string, number>) => setItens((atual) => descontarPagos(atual, pagos, chaveDoItem)), []);

  const value = useMemo<CarrinhoContextValue>(() => {
    const adicionarItem = (
      produto: Produto,
      tamanho: TamanhoEscolhido | null,
      quantidade: number,
      observacoes: string,
      opcoes: OpcaoEscolhida[] = [],
    ) => {
      rastrear("AddToCart");
      setItens((atual) => {
        const alvo = chave(produto.id, tamanho?.nome ?? null, observacoes, opcoes);
        const existente = atual.find((i) => chaveDoItem(i) === alvo);
        if (existente) {
          return atual.map((i) => (chaveDoItem(i) === alvo ? { ...i, quantidade: i.quantidade + quantidade } : i));
        }
        return [...atual, { produto, tamanho, quantidade, observacoes, opcoes }];
      });
    };

    const removerItem = (produtoId: string, tamanhoNome: string | null, observacoes: string, opcoes?: OpcaoEscolhida[]) => {
      const alvo = chave(produtoId, tamanhoNome, observacoes, opcoes);
      setItens((atual) => atual.filter((i) => chaveDoItem(i) !== alvo));
    };

    // Decrementa 1 unidade da linha (some a linha se chegar a zero) — usado no
    // stepper de "adição rápida" direto no card do cardápio.
    const decrementarItem = (produtoId: string, tamanhoNome: string | null, observacoes: string, opcoes?: OpcaoEscolhida[]) => {
      const alvo = chave(produtoId, tamanhoNome, observacoes, opcoes);
      setItens((atual) => {
        const existente = atual.find((i) => chaveDoItem(i) === alvo);
        if (!existente) return atual;
        if (existente.quantidade <= 1) return atual.filter((i) => chaveDoItem(i) !== alvo);
        return atual.map((i) => (chaveDoItem(i) === alvo ? { ...i, quantidade: i.quantidade - 1 } : i));
      });
    };

    const total = itens.reduce((soma, i) => soma + precoUnitarioItem(i) * i.quantidade, 0);
    const quantidadeTotal = itens.reduce((soma, i) => soma + i.quantidade, 0);

    const trocarItem = (chaveAntiga: string, novo: ItemCarrinho) => setItens((atual) => trocarLinha(atual, chaveAntiga, novo));

    return { trocarItem, itens, adicionarItem, removerItem, decrementarItem, limpar, total, quantidadeTotal, carregado, descontar, substituir: setItens };
  }, [itens, carregado, limpar, descontar]);

  return <CarrinhoContext.Provider value={value}>{children}</CarrinhoContext.Provider>;
}

export function useCarrinho() {
  const ctx = useContext(CarrinhoContext);
  if (!ctx) throw new Error("useCarrinho precisa estar dentro de <CarrinhoProvider>");
  return ctx;
}
