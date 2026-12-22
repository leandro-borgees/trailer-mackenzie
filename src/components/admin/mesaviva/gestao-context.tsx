"use client";

// Estado que vale em todas as telas da Gestão (vem do layout): a chave de abrir e
// fechar a loja, se falta pagamento e se o assistente está ligado.
import { createContext, useCallback, useContext, useState, type ReactNode } from "react";
import { useToast } from "@/components/ui/toast/toast-context";
import { atualizarLojaAbertaSupabase } from "@/lib/data/loja-config-actions";

interface Gestao {
  aberto: boolean;
  foraDoHorario: boolean;
  alternarAberto: () => void;
  recebePagamento: boolean;
  temAssistente: boolean;
}

const Contexto = createContext<Gestao | null>(null);

export const EVENTO_ABRIR_ASSISTENTE = "gestao:abrir-assistente";

export function GestaoProvider({
  lojaId,
  abertoInicial,
  foraDoHorario,
  recebePagamento,
  temAssistente,
  children,
}: {
  /** null no modo demonstração: a chave só muda na tela */
  lojaId: string | null;
  abertoInicial: boolean;
  foraDoHorario: boolean;
  recebePagamento: boolean;
  temAssistente: boolean;
  children: ReactNode;
}) {
  const [aberto, setAberto] = useState(abertoInicial);
  const [doServidor, setDoServidor] = useState(abertoInicial);
  // o servidor mandou um valor novo (router.refresh): ele vale
  if (doServidor !== abertoInicial) {
    setDoServidor(abertoInicial);
    setAberto(abertoInicial);
  }
  const { mostrarToast } = useToast();

  const alternarAberto = useCallback(async () => {
    const novo = !aberto;
    setAberto(novo);
    try {
      if (lojaId) await atualizarLojaAbertaSupabase(lojaId, novo);
      mostrarToast(novo ? "Loja aberta pra pedidos" : "Loja fechada pra pedidos");
    } catch (e) {
      setAberto(!novo);
      console.error(e);
      mostrarToast("Não deu pra atualizar o status da loja. Tente de novo.", "erro");
    }
  }, [aberto, lojaId, mostrarToast]);

  return (
    <Contexto.Provider value={{ aberto, foraDoHorario: foraDoHorario && aberto, alternarAberto, recebePagamento, temAssistente }}>
      {children}
    </Contexto.Provider>
  );
}

export function useGestao() {
  return useContext(Contexto);
}
