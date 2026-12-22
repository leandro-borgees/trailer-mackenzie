"use client";

// Estado que vale em todas as telas da Gestão (vem do layout): a chave de abrir e
// fechar a loja, se falta pagamento e se o assistente está ligado.
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { useToast } from "@/components/ui/toast/toast-context";
import { atualizarLojaAbertaSupabase } from "@/lib/data/loja-config-actions";
import { lojaEstaAberta, type ConfigAbertura } from "@/lib/loja/horario";

interface Gestao {
  aberto: boolean;
  foraDoHorario: boolean;
  alternarAberto: () => void;
  recebePagamento: boolean;
  temAssistente: boolean;
  /** true só enquanto o canal de tempo real do painel está conectado */
  aoVivo: boolean;
  setAoVivo: (v: boolean) => void;
}

const Contexto = createContext<Gestao | null>(null);

export const EVENTO_ABRIR_ASSISTENTE = "gestao:abrir-assistente";

export function GestaoProvider({
  lojaId,
  abertura,
  recebePagamento,
  temAssistente,
  children,
}: {
  /** null no modo demonstração: a chave só muda na tela */
  lojaId: string | null;
  abertura: ConfigAbertura;
  recebePagamento: boolean;
  temAssistente: boolean;
  children: ReactNode;
}) {
  const [aberto, setAberto] = useState(abertura.aberto);
  const [aoVivo, setAoVivo] = useState(false);
  const [doServidor, setDoServidor] = useState(abertura);
  // o servidor mandou a configuração de novo (router.refresh): ela vale
  if (doServidor !== abertura) {
    setDoServidor(abertura);
    setAberto(abertura.aberto);
  }
  // o layout não recarrega ao trocar de tela: o horário é conferido aqui, a cada minuto
  const [agora, setAgora] = useState(() => new Date());
  const router = useRouter();
  useEffect(() => {
    const relogio = setInterval(() => setAgora(new Date()), 60_000);
    // voltando pra aba depois de um tempo, relê a chave (pode ter mudado em outro aparelho)
    let saiuEm = 0;
    const aoMudar = () => {
      if (document.hidden) saiuEm = Date.now();
      else {
        setAgora(new Date());
        if (saiuEm && Date.now() - saiuEm > 60_000) router.refresh();
      }
    };
    document.addEventListener("visibilitychange", aoMudar);
    return () => {
      clearInterval(relogio);
      document.removeEventListener("visibilitychange", aoMudar);
    };
  }, [router]);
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
    <Contexto.Provider value={{ aberto, foraDoHorario: aberto && !lojaEstaAberta({ ...abertura, aberto }, agora), alternarAberto, recebePagamento, temAssistente, aoVivo, setAoVivo }}>
      {children}
    </Contexto.Provider>
  );
}

export function useGestao() {
  return useContext(Contexto);
}
