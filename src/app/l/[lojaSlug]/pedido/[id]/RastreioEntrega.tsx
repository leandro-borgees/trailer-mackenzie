"use client";

import { modoDemo } from "@/lib/mock/demo/modo";
import { botaoSecundario } from "@/components/cliente/botoes";
import { cn } from "@/lib/cn";
import { isSupabaseConfigured } from "@/lib/supabase/is-configured";
import { useEffect, useState } from "react";
import { MapaCliente } from "@/components/mapa/MapaCliente";
import { createClient } from "@/lib/supabase/client";
import { ativarAvisosDoPedido, pushSuportado } from "@/lib/push/push-client";
import { estimarChegada, type Chegada, type PosicaoEntregador } from "@/lib/entrega/rastreio";
import type { EnderecoEntrega } from "@/lib/entrega/pedido";

const CONSULTA_MS = 8_000;

/** O que vai em letra grande: o dado que o cliente abriu a tela para ver. */
function destaque(c: Exclude<Chegada, { tipo: "desatualizada" }>): { apoio: string; grande: string } {
  switch (c.tipo) {
    case "minutos":
      return { apoio: "Chega em aprox.", grande: `${c.min} min` };
    case "chegando":
      return { apoio: "O entregador está", grande: "Chegando!" };
    case "sem_estimativa":
      return { apoio: "O entregador está", grande: "A caminho" };
  }
}

/** Mapa com o entregador e a previsão. Só é montado enquanto o pedido está a caminho. */
export function RastreioEntrega({ pedidoId, endereco }: { pedidoId: string; endereco: EnderecoEntrega | null }) {
  const [pos, setPos] = useState<PosicaoEntregador | null>(null);
  const [agora, setAgora] = useState(() => Date.now());

  useEffect(() => {
    if (!isSupabaseConfigured) {
      // demonstração: uma posição parada perto da loja
      if (modoDemo) queueMicrotask(() => setPos({ lat: -23.536, lng: -46.744, atualizado_em: new Date().toISOString() }));
      return;
    }
    let desmontado = false;
    const supabase = createClient();
    async function consultar() {
      if (document.visibilityState !== "visible") return;
      const { data, error } = await supabase
        .from("entrega_rastreio")
        .select("lat, lng, atualizado_em")
        .eq("pedido_id", pedidoId)
        .maybeSingle();
      if (desmontado || error) return;
      setAgora(Date.now());
      if (data) setPos(data);
    }
    consultar();
    const t = setInterval(consultar, CONSULTA_MS);
    document.addEventListener("visibilitychange", consultar);
    return () => {
      desmontado = true;
      clearInterval(t);
      document.removeEventListener("visibilitychange", consultar);
    };
  }, [pedidoId]);

  // endereço achado só pelo CEP pode cair no centro da cidade: nem pino nem minutos
  const lat = endereco?.precisao === "cep" ? undefined : endereco?.lat;
  const lng = endereco?.precisao === "cep" ? undefined : endereco?.lng;
  const destino = typeof lat === "number" && typeof lng === "number" ? { lat, lng } : null;

  if (!pos)
    return (
      <p className="rounded-mv border border-line bg-card px-4 py-3 text-center text-[0.88rem] font-bold text-dark">
        Seu pedido saiu para entrega. A localização aparece aqui quando o entregador ligar o rastreio.
      </p>
    );

  const chegada = estimarChegada(pos, destino, agora);
  return (
    <section aria-label="Acompanhe o entregador" className="overflow-hidden rounded-mv border border-line bg-card">
      <div aria-live="polite" className="px-4 py-3 text-center">
        {chegada.tipo === "desatualizada" ? (
          <p className="text-[0.95rem] font-extrabold text-sit-entrega">
            Última posição às {new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit" }).format(new Date(pos.atualizado_em))}. O mapa pode não mostrar onde o entregador está agora.
          </p>
        ) : (
          <p>
            <span className="block text-[0.85rem] font-bold text-ink-soft">{destaque(chegada).apoio} </span>
            <span className="block font-display text-[2.25rem] leading-tight text-sit-entrega tabular-nums">{destaque(chegada).grande}</span>
          </p>
        )}
      </div>
      <div className="isolate h-56 w-full">
        <MapaCliente
          className="h-full"
          foco={{ chave: destino ? "com-destino" : "moto" }}
          pontos={[
            { id: "moto", lat: pos.lat, lng: pos.lng, tipo: "entregador", rotulo: "Entregador" },
            ...(destino ? [{ id: "destino", ...destino, tipo: "destino" as const, rotulo: "Seu endereço" }] : []),
          ]}
        />
      </div>
    </section>
  );
}

/** Convite pra receber o push de "saiu para entrega", sem aceitar as promoções da loja. */
export function AvisoDoPedido({ lojaId }: { lojaId: string }) {
  const [estado, setEstado] = useState<"oculto" | "oferecer" | "ativando" | "ativo">("oculto");
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    // depende do navegador: decidir só depois de montar evita erro de hidratação
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (pushSuportado() && process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY) setEstado("oferecer");
  }, []);

  if (estado === "oculto") return null;

  async function ativar() {
    setErro(null);
    setEstado("ativando");
    try {
      await ativarAvisosDoPedido(lojaId);
      setEstado("ativo");
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível ativar o aviso.");
      setEstado("oferecer");
    }
  }

  return (
    <div>
      {estado === "ativo" ? (
        <p className="rounded-mv bg-sit-pronto-suave px-4 py-3 text-center text-[0.88rem] font-bold text-sit-pronto">
          Pronto! Avisamos você quando o pedido sair para entrega.
        </p>
      ) : (
        <button
          type="button"
          onClick={ativar}
          disabled={estado === "ativando"}
          className={cn(botaoSecundario, "min-h-12 w-full disabled:opacity-60")}
        >
          Me avise quando sair para entrega
        </button>
      )}
      {erro && (
        <p role="alert" className="mt-2 text-center text-[0.8rem] text-sit-erro">
          {erro}
        </p>
      )}
    </div>
  );
}
