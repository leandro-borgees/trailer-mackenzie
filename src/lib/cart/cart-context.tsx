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

export interface ItemCarrinho {
  produto: Produto;
  quantidade: number;
  observacoes: string;
}

interface CarrinhoContextValue {
  itens: ItemCarrinho[];
  adicionarItem: (produto: Produto, quantidade: number, observacoes: string) => void;
  removerItem: (produtoId: string, observacoes: string) => void;
  decrementarItem: (produtoId: string, observacoes: string) => void;
  limpar: () => void;
  total: number;
  quantidadeTotal: number;
}

const CarrinhoContext = createContext<CarrinhoContextValue | null>(null);

const STORAGE_KEY = "trailler:carrinho";

function chave(produtoId: string, observacoes: string) {
  return `${produtoId}::${observacoes.trim()}`;
}

export function CarrinhoProvider({ children }: { children: ReactNode }) {
  const [itens, setItens] = useState<ItemCarrinho[]>([]);
  const [carregado, setCarregado] = useState(false);

  useEffect(() => {
    try {
      const salvo = window.localStorage.getItem(STORAGE_KEY);
      // eslint-disable-next-line react-hooks/set-state-in-effect -- carrega o carrinho salvo só depois da hidratação, de propósito (evita mismatch de SSR)
      if (salvo) setItens(JSON.parse(salvo));
    } catch {
      // localStorage indisponível (modo privado, etc.) — segue com carrinho vazio.
    }
    setCarregado(true);
  }, []);

  useEffect(() => {
    if (!carregado) return;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(itens));
    } catch {
      // idem — sem persistência nesse caso.
    }
  }, [itens, carregado]);

  const value = useMemo<CarrinhoContextValue>(() => {
    const adicionarItem = (produto: Produto, quantidade: number, observacoes: string) => {
      setItens((atual) => {
        const alvo = chave(produto.id, observacoes);
        const existente = atual.find((i) => chave(i.produto.id, i.observacoes) === alvo);
        if (existente) {
          return atual.map((i) =>
            chave(i.produto.id, i.observacoes) === alvo
              ? { ...i, quantidade: i.quantidade + quantidade }
              : i,
          );
        }
        return [...atual, { produto, quantidade, observacoes }];
      });
    };

    const removerItem = (produtoId: string, observacoes: string) => {
      const alvo = chave(produtoId, observacoes);
      setItens((atual) => atual.filter((i) => chave(i.produto.id, i.observacoes) !== alvo));
    };

    // Decrementa 1 unidade da linha (some a linha se chegar a zero) — usado no
    // stepper de "adição rápida" direto no card do cardápio.
    const decrementarItem = (produtoId: string, observacoes: string) => {
      const alvo = chave(produtoId, observacoes);
      setItens((atual) => {
        const existente = atual.find((i) => chave(i.produto.id, i.observacoes) === alvo);
        if (!existente) return atual;
        if (existente.quantidade <= 1) {
          return atual.filter((i) => chave(i.produto.id, i.observacoes) !== alvo);
        }
        return atual.map((i) =>
          chave(i.produto.id, i.observacoes) === alvo ? { ...i, quantidade: i.quantidade - 1 } : i,
        );
      });
    };

    const limpar = () => setItens([]);

    const total = itens.reduce((soma, i) => soma + i.produto.preco * i.quantidade, 0);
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
