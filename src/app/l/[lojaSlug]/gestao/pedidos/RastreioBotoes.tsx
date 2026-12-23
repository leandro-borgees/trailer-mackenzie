"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { Bike, Check, Copy, MapPin, MessageCircle } from "lucide-react";
import { Button } from "@/components/ui/shadcn/button";
import { formatHora } from "@/lib/format";
import { codigoPedido } from "@/lib/pedidos/codigo";
import { estadoRastreio } from "@/lib/pedidos/expedicao";
import { createClient } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/supabase/is-configured";
import { cn } from "@/lib/cn";
import type { PedidoAdmin } from "@/lib/types";

/** wa.me pede o número com o 55 e só dígitos; sem celular válido o WhatsApp deixa escolher o contato. */
function linkWhatsapp(texto: string, celular?: string | null): string {
  let numero = (celular ?? "").replace(/\D/g, "");
  if (numero.length === 10 || numero.length === 11) numero = `55${numero}`;
  if (!/^55\d{10,11}$/.test(numero)) numero = "";
  return `https://wa.me/${numero}?text=${encodeURIComponent(texto)}`;
}

/** Última atualização de posição de cada entrega da loja que está na rua: uma consulta pra todas.
 * null = ainda não sabemos (carregando ou sem conexão). */
export function usePosicoes(ids: string[]): Record<string, string> | null {
  const chave = [...ids].sort().join(",");
  const [posicoes, setPosicoes] = useState<Record<string, string> | null>(null);
  useEffect(() => {
    if (!chave || !isSupabaseConfigured) return;
    let desmontado = false;
    async function consultar() {
      if (document.visibilityState !== "visible") return;
      const { data, error } = await createClient().from("entrega_rastreio").select("pedido_id, atualizado_em").in("pedido_id", chave.split(","));
      if (desmontado || error) return;
      setPosicoes(Object.fromEntries(data.map((r) => [r.pedido_id as string, r.atualizado_em as string])));
    }
    void consultar();
    const t = setInterval(consultar, 15_000);
    document.addEventListener("visibilitychange", consultar);
    return () => {
      desmontado = true;
      clearInterval(t);
      document.removeEventListener("visibilitychange", consultar);
    };
  }, [chave]);
  return posicoes;
}

export function EstadoRastreioLinha({ atualizadoEm, agora }: { atualizadoEm: string | null; agora: number }) {
  const e = estadoRastreio(atualizadoEm, agora);
  return (
    <p className={cn("flex items-center gap-1.5 text-xs font-bold", e.tipo === "antigo" ? "text-sit-pendente" : "text-admin-muted-foreground")}>
      <MapPin className="size-3.5 shrink-0" />
      {e.tipo === "aguardando" ? "Rastreio aguardando início" : e.tipo === "atualizado" ? `Posição atualizada às ${formatHora(e.quando)}` : `Última posição antiga, das ${formatHora(e.quando)}`}
    </p>
  );
}

function Copiar({ url, rotulo }: { url: string; rotulo: string }) {
  const [estado, setEstado] = useState<"" | "ok" | "erro">("");
  return (
    <Button
      variant="outline"
      className="size-11 shrink-0"
      aria-label={`Copiar ${rotulo}`}
      title={`Copiar ${rotulo}`}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(url);
          setEstado("ok");
        } catch {
          setEstado("erro");
          window.prompt(rotulo, url);
        }
        setTimeout(() => setEstado(""), 2000);
      }}
    >
      {estado === "ok" ? <Check /> : <Copy />}
      <span className="sr-only" role="status">{estado === "ok" ? "Link copiado" : ""}</span>
    </Button>
  );
}

/** Entrega da loja na rua: "Link do entregador" (envia o GPS) e "Link de acompanhamento" (o cliente vê o mapa).
 * São <a> com o link já pronto, porque window.open depois de um fetch é bloqueado no celular. */
export function RastreioBotoes({ pedido, grande }: { pedido: PedidoAdmin; grande?: boolean }) {
  const { lojaSlug } = useParams<{ lojaSlug: string }>();
  const [links, setLinks] = useState<{ entregador: string | null; cliente: string } | null>(null);
  const codigo = codigoPedido(pedido);

  useEffect(() => {
    let desmontado = false;
    const origem = window.location.origin;
    fetch(`/api/entrega/rastreio/link?pedidoId=${encodeURIComponent(pedido.id)}`)
      .then(async (r) => (r.ok ? ((await r.json()) as { caminho: string; cliente: string }) : null))
      .catch(() => null)
      .then((d) => {
        if (desmontado) return;
        // sem link assinado, o acompanhamento continua na tela do pedido (pede login)
        setLinks({ cliente: `${origem}${d?.cliente ?? `/l/${lojaSlug}/pedido/${pedido.id}`}`, entregador: d ? `${origem}${d.caminho}` : null });
      });
    return () => {
      desmontado = true;
    };
  }, [pedido.id, lojaSlug]);

  if (!links) return null;
  const classe = cn("h-auto min-w-0 flex-1 justify-start whitespace-normal px-2 py-2 text-left font-bold", grande ? "min-h-12 text-sm" : "min-h-11 text-xs");
  return (
    <div className="space-y-2 px-3 pb-2">
      {links.entregador ? (
        <div className="flex gap-2">
          <Button asChild variant="outline" className={classe}>
            <a href={linkWhatsapp(`Entrega do pedido ${codigo}. Abra o link e toque em Iniciar entrega: ${links.entregador}`)} target="_blank" rel="noopener noreferrer">
              <Bike /> Link do entregador
            </a>
          </Button>
          <Copiar url={links.entregador} rotulo="link do entregador" />
        </div>
      ) : (
        <p className="text-xs text-sit-erro">Não foi possível gerar o link do entregador. Recarregue a página.</p>
      )}
      <div className="flex gap-2">
        <Button asChild variant="outline" className={classe}>
          <a href={linkWhatsapp(`Seu pedido ${codigo} saiu para entrega! Acompanhe aqui: ${links.cliente}`, pedido.cliente_celular)} target="_blank" rel="noopener noreferrer">
            <MessageCircle /> <span className="min-w-0 truncate">Avisar</span>
          </a>
        </Button>
        <Copiar url={links.cliente} rotulo="link de acompanhamento" />
      </div>
    </div>
  );
}
