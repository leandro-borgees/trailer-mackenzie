"use client";

import { useEffect } from "react";
import { eventoDoClique, GA_ID, gaValido } from "@/lib/marketing/analytics";

type Janela = Window & { dataLayer?: unknown[]; gtag?: (...args: unknown[]) => void } & Record<string, unknown>;

/** Google Analytics só na landing, e só no domínio de verdade: visitas, cliques e até onde a pessoa rolou. */
export function Analytics({ id = GA_ID }: { id?: string }) {
  useEffect(() => {
    if (!gaValido(id) || !/(^|\.)teifood\.com\.br$/.test(location.hostname)) return;
    const w = window as unknown as Janela;
    w[`ga-disable-${id}`] = false;
    if (!w.gtag) {
      w.dataLayer = [];
      // o gtag exige o objeto `arguments`, não um array
      w.gtag = function () {
        // eslint-disable-next-line prefer-rest-params
        w.dataLayer!.push(arguments);
      };
      w.gtag("js", new Date());
      // sem sinais de publicidade: aqui é só medir o site
      w.gtag("config", id, { allow_google_signals: false, allow_ad_personalization_signals: false });
      const s = document.createElement("script");
      s.async = true;
      s.src = `https://www.googletagmanager.com/gtag/js?id=${id}`;
      document.head.append(s);
    }

    const clicou = (e: MouseEvent) => {
      const alvo = (e.target as Element | null)?.closest?.("a, button");
      if (!alvo) return;
      const secao = alvo.closest("section[id]")?.id ?? (alvo.closest("header") ? "menu" : alvo.closest("footer") ? "rodape" : null);
      w.gtag!("event", eventoDoClique({ cta: alvo.getAttribute("data-cta"), secao }), {
        texto: (alvo.getAttribute("aria-label") ?? alvo.textContent ?? "").replace(/\s+/g, " ").trim().slice(0, 80),
      });
    };
    document.addEventListener("click", clicou, true);

    const vistas = new IntersectionObserver(
      (entradas) => {
        for (const { isIntersecting, target } of entradas) {
          if (!isIntersecting) continue;
          vistas.unobserve(target);
          w.gtag!("event", `viu_${target.id}`);
        }
      },
      // conta quando a seção chega ao meio da tela
      { rootMargin: "0px 0px -50% 0px" },
    );
    document.querySelectorAll("main section[id]").forEach((s) => vistas.observe(s));

    return () => {
      document.removeEventListener("click", clicou, true);
      vistas.disconnect();
      // saiu da landing (entrar, cardápio): para de medir
      w[`ga-disable-${id}`] = true;
    };
  }, [id]);

  return null;
}
