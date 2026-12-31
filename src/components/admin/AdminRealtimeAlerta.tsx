"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { tocarAlertaPedido } from "@/lib/som-alerta";
import { sireneLigada } from "@/lib/pedidos/sirene";
import { isSupabaseConfigured } from "@/lib/supabase/is-configured";
import { createClient } from "@/lib/supabase/client";
import { useLoja } from "@/lib/loja/loja-context";
import { useGestao } from "@/components/admin/teifood/gestao-context";
import { EVENTO_PENDENCIA_ESTOQUE } from "@/lib/estoque/eventos";
import { EVENTO_FILA_MUDOU, EVENTO_PEDIDO_ABERTO } from "@/lib/pedidos/eventos";

function ler(chave: string): string[] {
  try {
    return JSON.parse(localStorage.getItem(chave) ?? "[]") as string[];
  } catch {
    return [];
  }
}
function guardar(chave: string, ids: Set<string>) {
  try {
    localStorage.setItem(chave, JSON.stringify([...ids]));
  } catch {
    // sem localStorage: vale só nesta aba
  }
}

/** true só na primeira vez que este aparelho vê o pedido: evento repetido, atualização de
 * um pedido já avisado ou recarga da tela não tocam o alerta de novo. */
function primeiroAviso(lojaId: string, id: string, memoria: Set<string>): boolean {
  const chave = `trailler:alertados:${lojaId}`;
  let lista: string[] = [];
  try {
    lista = JSON.parse(localStorage.getItem(chave) ?? "[]") as string[];
  } catch {
    // sem localStorage: fica só a memória desta aba.
  }
  if (memoria.has(id) || lista.includes(id)) return false;
  memoria.add(id);
  try {
    localStorage.setItem(chave, JSON.stringify([...lista, id].slice(-300)));
  } catch {
    // idem
  }
  return true;
}

/** Fica escutando pedido novo em qualquer tela do painel de gestão — toca um
 * som e mostra um aviso com link direto pros pedidos, mesmo se o admin
 * estiver no dashboard ou no cardápio quando o pedido chegar. */
export function AdminRealtimeAlerta({ lojaId }: { lojaId: string }) {
  const [visivel, setVisivel] = useState(false);
  const [mensagem, setMensagem] = useState("🔔 Novo pedido chegou!");
  const [destino, setDestino] = useState("/gestao/pedidos");
  const pathname = usePathname();
  const { href } = useLoja();
  const setAoVivo = useGestao()?.setAoVivo;
  const setNaFila = useGestao()?.setNaFila;
  const contarFila = useCallback(async () => {
    if (!isSupabaseConfigured) return;
    const { count, error } = await createClient()
      .from("pedidos")
      .select("id", { count: "exact", head: true })
      .eq("loja_id", lojaId)
      .in("status", ["recebido", "em_preparo"]);
    // falhou: fica o último número, melhor que zerar
    if (!error) setNaFila?.(count ?? 0);
  }, [lojaId, setNaFila]);

  // o evento de tempo real atualiza na hora; o intervalo e a volta à aba cobrem queda de conexão
  useEffect(() => {
    void contarFila();
    const t = setInterval(contarFila, 60_000);
    const aoVoltar = () => document.visibilityState === "visible" && void contarFila();
    document.addEventListener("visibilitychange", aoVoltar);
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", aoVoltar);
    };
  }, [contarFila]);
  // pedidos novos ainda não abertos: enquanto houver algum, o alerta repete (e continua depois de recarregar)
  const chavePendentes = `trailler:por-abrir:${lojaId}`;
  const pendentes = useRef(new Set<string>());
  const [tocando, setTocando] = useState(false);
  const atender = useCallback(
    (id?: string) => {
      if (id) {
        if (!pendentes.current.delete(id)) return;
      } else pendentes.current.clear();
      guardar(chavePendentes, pendentes.current);
      if (!pendentes.current.size) setTocando(false);
    },
    [chavePendentes],
  );

  useEffect(() => {
    if (!isSupabaseConfigured) return;
    const ids = ler(chavePendentes);
    if (ids.length) {
      // só volta a tocar para o que ainda está em preparo
      createClient()
        .from("pedidos")
        .select("id")
        .in("id", ids)
        .in("status", ["recebido", "em_preparo"])
        .then(({ data }) => {
          if (!data) return;
          // outro aparelho pode ter adiantado o pedido; o que chegou durante a consulta continua
          const vivos = new Set(data.map((p) => p.id as string));
          for (const id of ids) if (vivos.has(id) && ler(chavePendentes).includes(id)) pendentes.current.add(id);
          guardar(chavePendentes, pendentes.current);
          if (pendentes.current.size) setTocando(true);
        });
    }
    // aberto em outra aba deste aparelho: aqui também para
    const aoMudar = (e: StorageEvent) => {
      if (e.key !== chavePendentes) return;
      pendentes.current = new Set(ler(chavePendentes));
      setTocando(pendentes.current.size > 0);
    };
    window.addEventListener("storage", aoMudar);
    return () => window.removeEventListener("storage", aoMudar);
  }, [chavePendentes]);

  useEffect(() => {
    if (!tocando) return;
    const t = setInterval(() => sireneLigada(lojaId) && tocarAlertaPedido(), 8000);
    return () => clearInterval(t);
  }, [tocando, lojaId]);

  useEffect(() => {
    const aoAbrir = (e: Event) => atender((e as CustomEvent<string>).detail);
    window.addEventListener(EVENTO_PEDIDO_ABERTO, aoAbrir);
    return () => window.removeEventListener(EVENTO_PEDIDO_ABERTO, aoAbrir);
  }, [atender]);

  useEffect(() => {
    if (!isSupabaseConfigured) return;

    let desmontado = false;
    const avisados = new Set<string>();
    const supabase = createClient();
    let canal: ReturnType<typeof supabase.channel> | undefined;

    // espera a sessão resolver antes de assinar — senão o "join" do canal sai
    // sem token de acesso e o RLS trata a conexão como anônima, sem erro
    // nenhum (só não recebe evento algum). Ver src/lib/supabase/client.ts.
    // O filtro do Realtime só aceita uma condição, então filtramos por
    // loja_id aqui e checamos o status dentro do callback.
    supabase.auth.getSession().then(() => {
      if (desmontado) return;
      canal = supabase
        // nome único por montagem — evita reaproveitar um canal que o Strict
        // Mode (dev) ainda está desinscrevendo de forma assíncrona.
        .channel(`admin-novo-pedido-${crypto.randomUUID()}`)
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: "pedidos", filter: `loja_id=eq.${lojaId}` },
          (payload) => {
            void contarFila();
            window.dispatchEvent(new Event(EVENTO_FILA_MUDOU));
            // pedido pago entra direto em "em_preparo" (antes: "recebido"). As
            // outras mudanças de status (pronto/cancelado) não disparam o alerta.
            const status = payload.new && "status" in payload.new ? payload.new.status : null;
            const id = payload.new && "id" in payload.new ? String(payload.new.id) : null;
            const linha = (payload.new ?? {}) as { estoque_pendente_em?: string | null; estorno_pendente_em?: string | null; origem?: string | null };
            // as faixas de estoque se atualizam por este evento (o canal é um só pra Gestão inteira)
            if (linha.estoque_pendente_em || linha.estorno_pendente_em) window.dispatchEvent(new Event(EVENTO_PENDENCIA_ESTOQUE));
            if (status === "aguardando_pagamento" && linha.estoque_pendente_em && id && primeiroAviso(lojaId, `estoque:${id}`, avisados)) {
              setMensagem("⚠️ Pedido pago sem estoque: você precisa decidir");
              setDestino("/gestao/estoque");
              setVisivel(true);
              if (sireneLigada(lojaId)) tocarAlertaPedido();
            }
            // saiu do preparo (pronto, cancelado...): alguém já viu
            if (id && status !== "recebido" && status !== "em_preparo") atender(id);
            if ((status === "recebido" || status === "em_preparo") && linha.origem !== "balcao" && id && primeiroAviso(lojaId, id, avisados)) {
              setMensagem("🔔 Novo pedido chegou!");
              setDestino("/gestao/pedidos");
              setVisivel(true);
              if (sireneLigada(lojaId)) tocarAlertaPedido();
              pendentes.current.add(id);
              guardar(chavePendentes, pendentes.current);
              setTocando(true);
            }
          },
        )
        // cliente do iFood pediu pra cancelar: a loja tem prazo pra responder
        .on(
          "postgres_changes",
          { event: "INSERT", schema: "public", table: "ifood_disputas", filter: `loja_id=eq.${lojaId}` },
          () => {
            setMensagem("⚠️ Cliente do iFood pediu pra cancelar um pedido");
            setDestino("/gestao/pedidos");
            setVisivel(true);
            if (sireneLigada(lojaId)) tocarAlertaPedido();
          },
        )
        // o topo só mostra "Ao vivo" enquanto o canal está de fato conectado
        .subscribe((situacao) => setAoVivo?.(situacao === "SUBSCRIBED"));
    });

    return () => {
      desmontado = true;
      setAoVivo?.(false);
      if (canal) supabase.removeChannel(canal);
    };
  }, [lojaId, setAoVivo, atender, chavePendentes, contarFila]);

  // ao navegar pra dentro de pedidos, o aviso já cumpriu o papel de chamar atenção.
  const mostrar = visivel && pathname !== href(destino);

  if (!mostrar) return null;

  return (
    <div className="fixed inset-x-0 top-0 z-50 flex justify-center px-4 pt-[calc(12px+env(safe-area-inset-top))]">
      <div className="flex w-full max-w-[400px] items-center justify-between gap-3 rounded-2xl border border-line border-l-4 border-l-mostarda bg-white px-4 py-3 text-titulo shadow-[0_10px_24px_color-mix(in_srgb,var(--mv-titulo)_35%,transparent)]">
        <span className="text-[0.86rem] font-bold">{mensagem}</span>
        <div className="flex items-center gap-3">
          <Link
            href={href(destino)}
            onClick={() => {
              setVisivel(false);
              atender();
            }}
            className="rounded-full bg-mostarda px-3 py-1.5 text-[0.78rem] font-extrabold text-titulo"
          >
            Ver
          </Link>
          <button
            type="button"
            onClick={() => {
              setVisivel(false);
              atender();
            }}
            aria-label="Fechar aviso"
            className="text-[0.9rem] text-titulo/60"
          >
            ✕
          </button>
        </div>
      </div>
    </div>
  );
}
