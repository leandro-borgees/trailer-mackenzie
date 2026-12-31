"use client";

// Estado que vale em todas as telas da Gestão (vem do layout): a chave de abrir e
// fechar a loja, se falta pagamento e se o assistente está ligado.
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Power } from "lucide-react";
import { ConfirmarExclusao } from "./confirmar-exclusao";
import { useToast } from "@/components/ui/toast/toast-context";
import { atualizarLojaAbertaSupabase } from "@/lib/data/loja-config-actions";
import { lojaEstaAberta, type ConfigAbertura } from "@/lib/loja/horario";

interface Gestao {
  /** null no modo demonstração */
  lojaId: string | null;
  aberto: boolean;
  foraDoHorario: boolean;
  alternarAberto: () => void;
  recebePagamento: boolean;
  temAssistente: boolean;
  /** true só enquanto o canal de tempo real do painel está conectado */
  aoVivo: boolean;
  setAoVivo: (v: boolean) => void;
  /** pedidos novos e em preparo: o contador do menu */
  naFila: number;
  setNaFila: (n: number) => void;
  /* o menu vive aqui porque o AppShell é remontado a cada tela */
  lojaSlug: string;
  nomeLoja: string;
  menuRecolhido: boolean;
  /** só depois do primeiro clique: no carregamento o menu nasce na posição certa, sem se mexer */
  menuAnimado: boolean;
  alternarMenu: () => void;
  gruposFechados: string[];
  alternarGrupo: (grupo: string) => void;
  /** 'atendente' esconde Financeiro/Pagamentos do menu e não muda preço (travado no banco também) */
  papel: "dono" | "gerente" | "atendente" | "operador";
}

const Contexto = createContext<Gestao | null>(null);

export const EVENTO_ABRIR_ASSISTENTE = "gestao:abrir-assistente";

export function GestaoProvider({
  lojaId,
  abertura,
  recebePagamento,
  temAssistente,
  papel,
  lojaSlug,
  nomeLoja,
  menuRecolhidoInicial,
  naFilaInicial = 0,
  children,
}: {
  lojaSlug: string;
  nomeLoja: string;
  menuRecolhidoInicial: boolean;
  /** só a demonstração informa; no sistema real o alerta de pedidos conta */
  naFilaInicial?: number;
  /** null no modo demonstração: a chave só muda na tela */
  lojaId: string | null;
  abertura: ConfigAbertura;
  recebePagamento: boolean;
  temAssistente: boolean;
  papel: "dono" | "gerente" | "atendente" | "operador";
  children: ReactNode;
}) {
  const [aberto, setAberto] = useState(abertura.aberto);
  const [aoVivo, setAoVivo] = useState(false);
  const [naFila, setNaFila] = useState(naFilaInicial);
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

  const [menuRecolhido, setMenuRecolhido] = useState(menuRecolhidoInicial);
  const [menuAnimado, setMenuAnimado] = useState(false);
  const [gruposFechados, setGruposFechados] = useState<string[]>([]);
  useEffect(() => {
    try {
      // o que foi recolhido só existe no navegador: lê uma vez, depois de montar
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setGruposFechados(JSON.parse(localStorage.getItem("mv-menu-fechados") ?? "[]"));
    } catch {}
  }, []);
  const alternarMenu = useCallback(() => {
    const novo = !menuRecolhido;
    setMenuAnimado(true);
    setMenuRecolhido(novo);
    // cookie: o servidor já desenha o menu certo no próximo carregamento
    document.cookie = `mv-menu=${novo ? "recolhido" : "aberto"}; path=/; max-age=31536000; samesite=lax`;
  }, [menuRecolhido]);
  const alternarGrupo = useCallback((grupo: string) => {
    setGruposFechados((v) => {
      const novo = v.includes(grupo) ? v.filter((x) => x !== grupo) : [...v, grupo];
      try {
        localStorage.setItem("mv-menu-fechados", JSON.stringify(novo));
      } catch {}
      return novo;
    });
  }, []);

  const [confirmarFechar, setConfirmarFechar] = useState(false);
  const gravarAberto = useCallback(async (novo: boolean) => {
    setAberto(novo);
    try {
      if (lojaId) await atualizarLojaAbertaSupabase(lojaId, novo);
      mostrarToast(novo ? "Loja aberta pra pedidos" : "Loja fechada pra pedidos");
    } catch (e) {
      setAberto(!novo);
      console.error(e);
      mostrarToast("Não deu pra atualizar o status da loja. Tente de novo.", "erro");
    }
  }, [lojaId, mostrarToast]);
  // fechar para os pedidos sem querer custa venda: pede confirmação. Abrir é direto.
  const alternarAberto = useCallback(() => {
    if (aberto) setConfirmarFechar(true);
    else void gravarAberto(true);
  }, [aberto, gravarAberto]);

  return (
    <Contexto.Provider value={{ lojaId, aberto, foraDoHorario: aberto && !lojaEstaAberta({ ...abertura, aberto }, agora), alternarAberto, recebePagamento, temAssistente, aoVivo, setAoVivo, naFila, setNaFila, lojaSlug, nomeLoja, menuRecolhido, menuAnimado, alternarMenu, gruposFechados, alternarGrupo, papel }}>
      {children}
      <ConfirmarExclusao
        aberto={confirmarFechar}
        titulo="Fechar a loja agora?"
        descricao="O cardápio para de aceitar pedidos até você abrir de novo."
        rotulo="Fechar a loja"
        icone={Power}
        onCancelar={() => setConfirmarFechar(false)}
        onConfirmar={() => {
          setConfirmarFechar(false);
          void gravarAberto(false);
        }}
      />
    </Contexto.Provider>
  );
}

export function useGestao() {
  return useContext(Contexto);
}
