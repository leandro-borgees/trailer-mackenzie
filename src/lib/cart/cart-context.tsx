"use client";

import {
  createContext,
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

export interface ItemCarrinho {
  produto: Produto;
  tamanho: TamanhoEscolhido | null;
  quantidade: number;
  observacoes: string;
}

interface CarrinhoContextValue {
  itens: ItemCarrinho[];
  adicionarItem: (
    produto: Produto,
    tamanho: TamanhoEscolhido | null,
    quantidade: number,
    observacoes: string,
  ) => void;
  removerItem: (produtoId: string, tamanhoNome: string | null, observacoes: string) => void;
  decrementarItem: (produtoId: string, tamanhoNome: string | null, observacoes: string) => void;
  limpar: () => void;
  total: number;
  quantidadeTotal: number;
}

const CarrinhoContext = createContext<CarrinhoContextValue | null>(null);

function chave(produtoId: string, tamanhoNome: string | null, observacoes: string) {
  return `${produtoId}::${tamanhoNome ?? ""}::${observacoes.trim()}`;
}

function precoUnitario(item: Pick<ItemCarrinho, "produto" | "tamanho">) {
  return item.tamanho?.preco ?? item.produto.preco;
}

export function CarrinhoProvider({ lojaId, children }: { lojaId: string; children: ReactNode }) {
  const storageKey = `trailler:carrinho:${lojaId}`;
  const [itens, setItens] = useState<ItemCarrinho[]>([]);
  const [carregado, setCarregado] = useState(false);

  useEffect(() => {
    try {
      const salvo = window.localStorage.getItem(storageKey);
      // eslint-disable-next-line react-hooks/set-state-in-effect -- carrega o carrinho salvo só depois da hidratação, de propósito (evita mismatch de SSR)
      if (salvo) setItens(JSON.parse(salvo));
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

  const value = useMemo<CarrinhoContextValue>(() => {
    const adicionarItem = (
      produto: Produto,
      tamanho: TamanhoEscolhido | null,
      quantidade: number,
      observacoes: string,
    ) => {
      setItens((atual) => {
        const alvo = chave(produto.id, tamanho?.nome ?? null, observacoes);
        const existente = atual.find((i) => chave(i.produto.id, i.tamanho?.nome ?? null, i.observacoes) === alvo);
        if (existente) {
          return atual.map((i) =>
            chave(i.produto.id, i.tamanho?.nome ?? null, i.observacoes) === alvo
              ? { ...i, quantidade: i.quantidade + quantidade }
              : i,
          );
        }
        return [...atual, { produto, tamanho, quantidade, observacoes }];
      });
    };

    const removerItem = (produtoId: string, tamanhoNome: string | null, observacoes: string) => {
      const alvo = chave(produtoId, tamanhoNome, observacoes);
      setItens((atual) => atual.filter((i) => chave(i.produto.id, i.tamanho?.nome ?? null, i.observacoes) !== alvo));
    };

    // Decrementa 1 unidade da linha (some a linha se chegar a zero) — usado no
    // stepper de "adição rápida" direto no card do cardápio.
    const decrementarItem = (produtoId: string, tamanhoNome: string | null, observacoes: string) => {
      const alvo = chave(produtoId, tamanhoNome, observacoes);
      setItens((atual) => {
        const existente = atual.find((i) => chave(i.produto.id, i.tamanho?.nome ?? null, i.observacoes) === alvo);
        if (!existente) return atual;
        if (existente.quantidade <= 1) {
          return atual.filter((i) => chave(i.produto.id, i.tamanho?.nome ?? null, i.observacoes) !== alvo);
        }
        return atual.map((i) =>
          chave(i.produto.id, i.tamanho?.nome ?? null, i.observacoes) === alvo
            ? { ...i, quantidade: i.quantidade - 1 }
            : i,
        );
      });
    };

    const limpar = () => setItens([]);

    const total = itens.reduce((soma, i) => soma + precoUnitario(i) * i.quantidade, 0);
    const quantidadeTotal = itens.reduce((soma, i) => soma + i.quantidade, 0);

    return { itens, adicionarItem, removerItem, decrementarItem, limpar, total, quantidadeTotal };
  }, [itens]);

  return <CarrinhoContext.Provider value={value}>{children}</CarrinhoContext.Provider>;
}

export function useCarrinho() {
  const ctx = useContext(CarrinhoContext);
  if (!ctx) throw new Error("useCarrinho precisa estar dentro de <CarrinhoProvider>");
  return ctx;
}
