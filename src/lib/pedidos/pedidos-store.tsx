"use client";

// Substituto client-side (localStorage) da tabela `pedidos` enquanto o
// Supabase não está configurado. Quando o backend existir, isso é trocado
// por: criar_pedido()/atualizar_status_pedido() (RPC) + leitura via
// Supabase Realtime — a criação e o avanço de status deixam de ser locais.

import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { precoUnitarioItem, type ItemCarrinho } from "@/lib/cart/cart-context";
import type { PedidoAdmin, PedidoItem, StatusPedido } from "@/lib/types";
import { perfilMock } from "@/lib/mock/perfil";

const STORAGE_KEY = "trailler:pedidos";

const agora = () => new Date().toISOString();

function pedidoSeed(
  id: string,
  clienteId: string,
  clienteNome: string,
  status: StatusPedido,
  itensBase: Array<{ produtoId: string; nome: string; quantidade: number; preco: number }>,
  // ISO fixo, não relativo a Date.now() — um valor relativo calculado no
  // carregamento do módulo fica levemente diferente entre o render do
  // servidor e a hidratação no cliente, causando mismatch de hidratação.
  criadoEm: string,
): PedidoAdmin {
  const itens: PedidoItem[] = itensBase.map((i, idx) => ({
    id: `${id}-item-${idx}`,
    pedido_id: id,
    produto_id: i.produtoId,
    nome_produto_no_momento: i.nome,
    tamanho_nome: null,
    quantidade: i.quantidade,
    preco_no_momento: i.preco,
    observacoes: null,
  }));
  const valor_total = itens.reduce((s, i) => s + i.preco_no_momento * i.quantidade, 0);
  return {
    id,
    cliente_id: clienteId,
    cliente_nome: clienteNome,
    status,
    valor_total,
    pagamento_gateway: "mercado_pago",
    pagamento_metodo: "pix",
    pagamento_referencia: null,
    criado_em: criadoEm,
    atualizado_em: criadoEm,
    itens,
  };
}

const seedPedidos: PedidoAdmin[] = [
  pedidoSeed(
    "1041",
    "demo-patricia",
    "Patrícia Alves",
    "recebido",
    [
      { produtoId: "burger-classico", nome: "Burger Clássico", quantidade: 2, preco: 24.9 },
      { produtoId: "suco-natural", nome: "Suco Natural", quantidade: 1, preco: 9.9 },
    ],
    "2026-02-10T11:04:00.000Z",
  ),
  pedidoSeed(
    "1042",
    perfilMock.id,
    `${perfilMock.nome} ${perfilMock.sobrenome}`,
    "em_preparo",
    [{ produtoId: "frango-crocante", nome: "Frango Crocante", quantidade: 3, preco: 25.9 }],
    "2026-02-10T11:12:00.000Z",
  ),
  pedidoSeed(
    "1039",
    "demo-juliana",
    "Juliana Prado",
    "finalizado",
    [
      { produtoId: "burger-fresh", nome: "Burger Fresh", quantidade: 1, preco: 22.9 },
      { produtoId: "brownie", nome: "Brownie", quantidade: 1, preco: 12.9 },
    ],
    "2026-02-10T10:40:00.000Z",
  ),
];

interface PedidosContextValue {
  pedidos: PedidoAdmin[];
  criarPedido: (itens: ItemCarrinho[]) => PedidoAdmin;
  avancarStatus: (pedidoId: string, novoStatus: StatusPedido) => void;
  getPedido: (id: string) => PedidoAdmin | undefined;
  pedidosDoCliente: (clienteId: string) => PedidoAdmin[];
  pedidosAdmin: () => PedidoAdmin[];
}

const PedidosContext = createContext<PedidosContextValue | null>(null);

export function PedidosProvider({ children }: { children: ReactNode }) {
  const [pedidos, setPedidos] = useState<PedidoAdmin[]>(seedPedidos);
  const [carregado, setCarregado] = useState(false);

  useEffect(() => {
    try {
      const salvo = window.localStorage.getItem(STORAGE_KEY);
      // eslint-disable-next-line react-hooks/set-state-in-effect -- carrega os pedidos salvos só depois da hidratação, de propósito (evita mismatch de SSR)
      if (salvo) setPedidos(JSON.parse(salvo));
    } catch {
      // sem persistência — segue com os pedidos de demonstração.
    }
    setCarregado(true);
  }, []);

  useEffect(() => {
    if (!carregado) return;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(pedidos));
    } catch {
      // idem.
    }
  }, [pedidos, carregado]);

  const value = useMemo<PedidosContextValue>(() => {
    const criarPedido = (itens: ItemCarrinho[]): PedidoAdmin => {
      const id = Date.now().toString().slice(-6);
      const criadoEm = agora();
      const novo: PedidoAdmin = {
        id,
        cliente_id: perfilMock.id,
        cliente_nome: `${perfilMock.nome} ${perfilMock.sobrenome}`,
        // Pedido nasce aguardando confirmação do Mercado Pago — na versão
        // mock avançamos direto pra "em_preparo" pra simular o webhook.
        status: "em_preparo",
        valor_total: itens.reduce((s, i) => s + precoUnitarioItem(i) * i.quantidade, 0),
        pagamento_gateway: "mercado_pago",
        pagamento_metodo: "pix",
        pagamento_referencia: null,
        criado_em: criadoEm,
        atualizado_em: criadoEm,
        itens: itens.map((i, idx) => ({
          id: `${id}-item-${idx}`,
          pedido_id: id,
          produto_id: i.produto.id,
          nome_produto_no_momento: i.produto.nome,
          tamanho_nome: i.tamanho?.nome ?? null,
          quantidade: i.quantidade,
          preco_no_momento: precoUnitarioItem(i),
          observacoes: i.observacoes.trim() || null,
          opcoes: i.opcoes.length ? i.opcoes.map((o) => ({ nome: o.nome, quantidade: o.quantidade, preco: o.preco })) : null,
        })),
      };
      setPedidos((atual) => [novo, ...atual]);
      return novo;
    };

    const avancarStatus = (pedidoId: string, novoStatus: StatusPedido) => {
      setPedidos((atual) =>
        atual.map((p) =>
          p.id === pedidoId ? { ...p, status: novoStatus, atualizado_em: agora() } : p,
        ),
      );
    };

    const getPedido = (id: string) => pedidos.find((p) => p.id === id);

    const pedidosDoCliente = (clienteId: string) =>
      pedidos
        .filter((p) => p.cliente_id === clienteId)
        .sort((a, b) => b.criado_em.localeCompare(a.criado_em));

    const pedidosAdmin = () =>
      pedidos
        .filter((p) => p.status !== "aguardando_pagamento")
        .sort((a, b) => b.criado_em.localeCompare(a.criado_em));

    return { pedidos, criarPedido, avancarStatus, getPedido, pedidosDoCliente, pedidosAdmin };
  }, [pedidos]);

  return <PedidosContext.Provider value={value}>{children}</PedidosContext.Provider>;
}

export function usePedidos() {
  const ctx = useContext(PedidosContext);
  if (!ctx) throw new Error("usePedidos precisa estar dentro de <PedidosProvider>");
  return ctx;
}
