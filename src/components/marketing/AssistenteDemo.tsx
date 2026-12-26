"use client";

// Demonstração do assistente no site de venda. Nada aqui chama a IA nem grava: são exemplos
// fixos do que o assistente faz no painel (src/lib/assistente/ferramentas.ts). Manter fiel:
// disponibilidade, abrir/fechar, tempo de preparo e rascunho de campanha executam na hora;
// preço, promoção, horário e entrega pedem "Confirmar".
import { useState } from "react";
import { Check, Mic, Sparkles } from "lucide-react";
import { cn } from "@/lib/cn";

const exemplos = [
  { curto: "Acabou um produto", pedido: "Acabou o bacon, pausa o X-Bacon.", resposta: "Pronto. O X-Bacon saiu do cardápio até você voltar a vender.", cartao: "X-Bacon pausado", confirma: false },
  { curto: "Cozinha cheia", pedido: "Tá lotado, sobe o preparo pra 40 minutos.", resposta: "Feito. O tempo médio de preparo agora é de 40 minutos.", cartao: "Preparo: 40 min", confirma: false },
  { curto: "Mudar preço", pedido: "Muda o Smash duplo pra R$ 32,90.", resposta: "Confira antes de eu gravar.", cartao: "Smash duplo · R$ 29,90 → R$ 32,90", confirma: true },
  { curto: "Criar promoção", pedido: "Coloca 15% no combo da casa até domingo.", resposta: "Montei a promoção. Só vale depois do seu toque.", cartao: "Combo da casa · 15% até domingo", confirma: true },
];

export function AssistenteDemo() {
  const [i, setI] = useState(0);
  const [confirmado, setConfirmado] = useState(false);
  const e = exemplos[i];
  const feito = !e.confirma || confirmado;

  return (
    <div className="grid min-w-0 gap-4">
      <div role="group" aria-label="Exemplos de pedido ao assistente" className="grid grid-cols-2 gap-2">
        {exemplos.map((x, n) => (
          <button
            key={x.curto}
            type="button"
            aria-pressed={n === i}
            onClick={() => {
              setI(n);
              setConfirmado(false);
            }}
            className={cn(
              "min-h-11 rounded-[9px] border px-3 py-2 text-sm font-bold transition-colors",
              n === i ? "border-white bg-white text-navy" : "border-white/25 text-white hover:border-white/60",
            )}
          >
            {x.curto}
          </button>
        ))}
      </div>
      <div className="min-h-[300px] rounded-2xl bg-admin-card p-4 text-admin-foreground sm:p-5" aria-live="polite">
        <p className="flex items-center gap-2 text-sm font-extrabold">
          <Sparkles className="size-4 text-destaque" />
          Assistente
          <span className="ml-auto rounded-full bg-admin-muted px-2 py-0.5 text-xs font-semibold text-admin-muted-foreground">exemplo</span>
        </p>
        <div key={i} className="site-arrive mt-4 grid gap-3">
          <p className="ml-auto flex max-w-[85%] items-start gap-2 rounded-2xl rounded-br-sm bg-navy px-4 py-3 text-sm text-white">
            <Mic className="mt-0.5 size-4 shrink-0" aria-hidden />
            {e.pedido}
          </p>
          <p className="max-w-[85%] rounded-2xl rounded-bl-sm bg-coluna px-4 py-3 text-sm">{confirmado ? "Gravado. Já está valendo." : e.resposta}</p>
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-mv border border-admin-border p-3">
            <span className="text-sm font-bold tabular-nums">{e.cartao}</span>
            {feito ? (
              <span className="inline-flex min-h-11 items-center gap-1.5 text-sm font-bold text-admin-success">
                <Check className="size-4" /> Feito
              </span>
            ) : (
              <button type="button" onClick={() => setConfirmado(true)} className="min-h-11 rounded-[7px] bg-destaque-solido px-4 text-sm font-bold text-white">
                Confirmar
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
