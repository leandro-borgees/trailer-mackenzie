"use client";

// Substituto client-side (localStorage) da tabela `produtos`, usado só pelo
// painel de admin (cardápio) enquanto o Supabase não está configurado. Ao
// configurar, isso vira insert/update/delete direto na tabela `produtos`
// (a leitura do cardápio do cliente já passa por src/lib/data/produtos.ts).

import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { produtosMock } from "@/lib/mock/produtos";
import type { Produto } from "@/lib/types";

const STORAGE_KEY = "trailler:produtos-admin";

interface NovoProduto {
  nome: string;
  categoria: string;
  preco: number;
  descricao?: string | null;
  imagem_url?: string | null;
  tamanhos?: { nome: string; preco: number }[];
}

interface ProdutosContextValue {
  produtos: Produto[];
  adicionarProduto: (novo: NovoProduto) => void;
  alternarDisponivel: (id: string) => void;
  remover: (id: string) => void;
}

const ProdutosContext = createContext<ProdutosContextValue | null>(null);

export function ProdutosProvider({ children }: { children: ReactNode }) {
  const [produtos, setProdutos] = useState<Produto[]>(produtosMock);
  const [carregado, setCarregado] = useState(false);

  useEffect(() => {
    try {
      const salvo = window.localStorage.getItem(STORAGE_KEY);
      // eslint-disable-next-line react-hooks/set-state-in-effect -- carrega o catálogo salvo só depois da hidratação, de propósito (evita mismatch de SSR)
      if (salvo) setProdutos(JSON.parse(salvo));
    } catch {
      // sem persistência — segue com o catálogo de demonstração.
    }
    setCarregado(true);
  }, []);

  useEffect(() => {
    if (!carregado) return;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(produtos));
    } catch {
      // idem.
    }
  }, [produtos, carregado]);

  const value = useMemo<ProdutosContextValue>(() => {
    const adicionarProduto = (novo: NovoProduto) => {
      const id = `produto-${Date.now()}`;
      const temTamanhos = (novo.tamanhos?.length ?? 0) > 0;
      const produto: Produto = {
        id,
        nome: novo.nome,
        descricao: novo.descricao?.trim() || null,
        categoria: novo.categoria,
        preco: temTamanhos ? Math.min(...novo.tamanhos!.map((t) => t.preco)) : novo.preco,
        imagem_url: novo.imagem_url ?? null,
        disponivel_hoje: true,
        ativo: true,
        criado_em: new Date().toISOString(),
        gerenciar_estoque: false,
        estoque_quantidade: null,
        tamanhos: temTamanhos
          ? novo.tamanhos!.map((t, ordem) => ({ id: `${id}-tam-${ordem}`, produto_id: id, nome: t.nome, preco: t.preco, ordem }))
          : [],
      };
      setProdutos((atual) => [...atual, produto]);
    };

    const alternarDisponivel = (id: string) => {
      setProdutos((atual) =>
        atual.map((p) => (p.id === id ? { ...p, disponivel_hoje: !p.disponivel_hoje } : p)),
      );
    };

    const remover = (id: string) => {
      setProdutos((atual) => atual.filter((p) => p.id !== id));
    };

    return { produtos, adicionarProduto, alternarDisponivel, remover };
  }, [produtos]);

  return <ProdutosContext.Provider value={value}>{children}</ProdutosContext.Provider>;
}

export function useProdutosAdmin() {
  const ctx = useContext(ProdutosContext);
  if (!ctx) throw new Error("useProdutosAdmin precisa estar dentro de <ProdutosProvider>");
  return ctx;
}
