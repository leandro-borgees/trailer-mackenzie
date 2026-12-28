"use client";

/* eslint-disable @next/next/no-img-element */
import { Heart, MessageCircle, Send } from "lucide-react";
import { useState } from "react";
import type { Rascunho } from "@/lib/ads/campanha";

/** Como o anúncio deve ficar. É uma aproximação: quem monta o anúncio final é a Meta. */
export function Previa({ r, loja, videoLocal }: { r: Rascunho; loja: string; videoLocal?: string }) {
  const [vertical, setVertical] = useState(false);
  const podeVertical = r.formatos.some((f) => f !== "feed");
  const alto = (vertical && podeVertical) || !r.formatos.includes("feed");

  const botao = r.objetivo === "whatsapp" ? "Enviar mensagem" : "Pedir agora";
  const midia =
    r.midia === "video" && videoLocal ? (
      <video src={videoLocal} poster={r.imagem} muted loop autoPlay playsInline className="h-full w-full object-cover" />
    ) : r.imagem ? (
      <img src={r.imagem} alt="" className="h-full w-full object-cover" />
    ) : (
      <span className="flex h-full items-center justify-center text-sm text-admin-muted-foreground">Sua foto aparece aqui</span>
    );
  const quem = (
    <div className="flex items-center gap-2 p-3">
      <span className="flex size-8 items-center justify-center rounded-full bg-admin-primary text-sm font-bold text-admin-primary-foreground">{loja.slice(0, 1).toUpperCase()}</span>
      <span className="min-w-0">
        <span className="block truncate text-sm font-bold">{loja}</span>
        <span className="block text-xs">Patrocinado</span>
      </span>
    </div>
  );

  return (
    <figure aria-label="Prévia do anúncio" className="mx-auto w-full max-w-72 space-y-3">
      {podeVertical && r.formatos.includes("feed") && (
        <div className="flex justify-center gap-2" role="group" aria-label="Formato da prévia">
          {(["Feed", "Stories e Reels"] as const).map((nome, i) => (
            <button key={nome} type="button" aria-pressed={vertical === Boolean(i)} onClick={() => setVertical(Boolean(i))} className={`h-11 rounded-full px-4 text-xs font-bold ${vertical === Boolean(i) ? "bg-admin-secondary" : ""}`}>
              {nome}
            </button>
          ))}
        </div>
      )}
      <div className="overflow-hidden rounded-3xl border border-admin-border bg-admin-card shadow-lg">
        {alto ? (
          <div className="relative aspect-[9/16] bg-admin-muted">
            {midia}
            <div className="absolute inset-x-0 top-0 bg-admin-card/90">{quem}</div>
            <div className="absolute inset-x-0 bottom-0 space-y-2 bg-admin-card/90 p-3">
              <p className="line-clamp-3 text-xs">{r.texto}</p>
              <p className="rounded-full bg-admin-primary py-2 text-center text-xs font-bold text-admin-primary-foreground">{botao}</p>
            </div>
          </div>
        ) : (
          <>
            {quem}
            <div className="aspect-square bg-admin-muted">{midia}</div>
            <p className="flex items-center justify-between bg-admin-secondary px-3 py-2 text-xs font-bold">
              teifood.com.br<span className="rounded-md bg-admin-primary px-3 py-1 text-admin-primary-foreground">{botao}</span>
            </p>
            <div className="flex gap-3 px-3 pt-3" aria-hidden="true">
              <Heart className="size-5" />
              <MessageCircle className="size-5" />
              <Send className="size-5" />
            </div>
            <p className="line-clamp-4 whitespace-pre-wrap p-3 text-xs">{r.texto}</p>
          </>
        )}
      </div>
    </figure>
  );
}
