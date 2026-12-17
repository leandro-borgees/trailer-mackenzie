"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { Bike, MessageCircle } from "lucide-react";
import { Button } from "@/components/ui/shadcn/button";
import { codigoPedido } from "@/lib/pedidos/codigo";
import type { PedidoAdmin } from "@/lib/types";

/** wa.me pede o número com o 55 e só dígitos; sem celular válido o WhatsApp deixa escolher o contato. */
function linkWhatsapp(texto: string, celular?: string | null): string {
  let numero = (celular ?? "").replace(/\D/g, "");
  if (numero.length === 10 || numero.length === 11) numero = `55${numero}`;
  if (!/^55\d{10,11}$/.test(numero)) numero = "";
  return `https://wa.me/${numero}?text=${encodeURIComponent(texto)}`;
}

/** Entrega própria na rua: link do GPS pro entregador e link do acompanhamento pro cliente.
 * São <a> com o link já pronto, porque window.open depois de um fetch é bloqueado no celular. */
export function RastreioBotoes({ pedido, grande }: { pedido: PedidoAdmin; grande?: boolean }) {
  const { lojaSlug } = useParams<{ lojaSlug: string }>();
  const [links, setLinks] = useState<{ entregador: string | null; cliente: string } | null>(null);
  const codigo = codigoPedido(pedido);
  const celular = pedido.cliente_celular;

  useEffect(() => {
    let desmontado = false;
    const origem = window.location.origin;
    const cliente = linkWhatsapp(
      `Seu pedido ${codigo} saiu para entrega! Acompanhe o entregador aqui: ${origem}/l/${lojaSlug}/pedido/${pedido.id}`,
      celular,
    );
    fetch(`/api/entrega/rastreio/link?pedidoId=${encodeURIComponent(pedido.id)}`)
      .then(async (r) => (r.ok ? ((await r.json()) as { caminho: string }).caminho : null))
      .catch(() => null)
      .then((caminho) => {
        if (desmontado) return;
        setLinks({
          cliente,
          entregador: caminho
            ? linkWhatsapp(`Entrega do pedido ${codigo}. Abra o link e toque em Iniciar entrega: ${origem}${caminho}`)
            : null,
        });
      });
    return () => {
      desmontado = true;
    };
  }, [pedido.id, codigo, celular, lojaSlug]);

  if (!links) return null;
  const classe = grande ? "h-auto min-h-12 w-full whitespace-normal py-2 text-sm font-bold" : "h-auto min-h-10 w-full whitespace-normal px-2 py-2 text-xs font-bold";
  return (
    <div className="space-y-2 px-4 pb-2">
      {links.entregador ? (
        <Button asChild variant="outline" className={classe}>
          <a href={links.entregador} target="_blank" rel="noopener noreferrer">
            <Bike /> Mandar pro entregador
          </a>
        </Button>
      ) : (
        <p className="text-xs text-admin-destructive">Não foi possível gerar o link do entregador. Recarregue a página.</p>
      )}
      <Button asChild variant="outline" className={classe}>
        <a href={links.cliente} target="_blank" rel="noopener noreferrer">
          <MessageCircle /> Avisar cliente
        </a>
      </Button>
    </div>
  );
}
