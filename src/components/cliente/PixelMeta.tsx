"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { pixelValido, rastrear } from "@/lib/pixel";

type Fbq = ((...args: unknown[]) => void) & { queue: unknown[][]; callMethod?: (...args: unknown[]) => void; loaded?: boolean; version?: string; disablePushState?: boolean; push?: unknown };

/** Pixel da Meta da loja, só nas telas do cliente (nunca no painel). */
export function PixelMeta({ id }: { id: string | null }) {
  const caminho = usePathname();
  const noPainel = caminho.includes("/gestao");

  useEffect(() => {
    if (!pixelValido(id) || noPainel) return;
    const w = window as unknown as { fbq?: Fbq; _fbq?: Fbq };
    if (!w.fbq) {
      const fbq = ((...args: unknown[]) => (fbq.callMethod ? fbq.callMethod(...args) : void fbq.queue.push(args))) as Fbq;
      Object.assign(fbq, { queue: [], loaded: true, version: "2.0", push: fbq, disablePushState: true });
      w.fbq = w._fbq = fbq;
      const s = document.createElement("script");
      s.async = true;
      s.src = "https://connect.facebook.net/en_US/fbevents.js";
      document.head.append(s);
      // sem coleta automática de textos e formulários da página
      fbq("set", "autoConfig", false, id);
      fbq("init", id);
    }
    rastrear("PageView");
  }, [id, noPainel, caminho]);

  return null;
}
