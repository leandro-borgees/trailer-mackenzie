"use client";

import Script from "next/script";

/** Widget de chat do iFood (conversa com o cliente do pedido). Botão flutuante
 * do próprio iFood; a autorização é feita uma vez por aparelho, no Portal do
 * Parceiro. Inicializar UMA vez só, com parâmetros válidos (senão perde a sessão). */
export function IfoodWidget({ merchantIds }: { merchantIds: string[] }) {
  const widgetId = process.env.NEXT_PUBLIC_IFOOD_WIDGET_ID;
  if (!widgetId || merchantIds.length === 0) return null;

  return (
    <Script
      src="https://widgets.ifood.com.br/widget.js"
      strategy="afterInteractive"
      onLoad={() => {
        const w = window as unknown as {
          iFoodWidget?: { init: (c: { widgetId: string; merchantIds: string[] }) => void };
        };
        w.iFoodWidget?.init({ widgetId, merchantIds });
      }}
    />
  );
}
